import { PlatformSettingsService } from '../src/modules/platform-settings/platform-settings.service';
import { NotificationsService } from '../src/modules/notifications/notifications.service';
/**
 * Nobody reaches the data of another tenant, by any address of the API.
 * Runs against a real, migrated and disposable database: DATABASE_URL.
 */
process.env.FRONTEND_URL = 'http://platform.test';
process.env.CORS_ORIGINS = 'http://platform.test';
process.env.CRYPTO_MASTER_KEY = 'only-for-this-test';
process.env.GOOGLE_CLIENT_ID = 'platform-client';
process.env.GOOGLE_CLIENT_SECRET = 'platform-secret';
// Nothing here needs Redis, and nobody's own one should be touched.
process.env.REDIS_URL = 'redis://127.0.0.1:1';

import { randomUUID } from 'crypto';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
const directory = mkdtempSync(join(tmpdir(), 'tenant-data-'));
process.env.DOCUMENTS_STORAGE_PATH = directory;
process.env.ASTROLOGY_CONFIG_FILE = join(directory, 'astrology.json');

import type { INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import { Prisma, PrismaClient } from '@prisma/client';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { GlobalExceptionFilter } from '../src/common/filters/global-exception.filter';
import { PrismaService } from '../src/database/prisma.service';
import { TenantSites } from '../src/database/tenant-sites.service';
import { MAIN_TENANT_ID, runInTenant } from '../src/database/tenant-scope';
import { AnalyticsProcessor } from '../src/modules/analytics/analytics.processor';
import { AppointmentsService } from '../src/modules/appointments/appointments.service';
import { SearchIndexingProcessor } from '../src/modules/elasticsearch/search-indexing.processor';
import { PaymentProviderRegistryService } from '../src/modules/payments/providers/payment-provider-registry.service';
import { AREAS } from '../src/modules/tenants/permissions';
import { AppointmentReminderProcessor } from '../src/queue/processors/appointment-reminder.processor';
import { DocumentProcessor } from '../src/queue/processors/document.processor';
import { NotificationProcessor } from '../src/queue/processors/notification.processor';
import { PaymentRetryProcessor } from '../src/queue/processors/payment-retry.processor';
import { QueueService } from '../src/queue/queue.service';
import { RedisService } from '../src/redis/redis.service';

jest.setTimeout(150_000);

const run = randomUUID().slice(0, 8);
const HOUR = 3_600_000;
const models = Prisma.dmmf.datamodel.models;
const tenantModels = models.filter(({ name, fields }) => !name.startsWith('Tenant') && name !== 'Provider' && fields.some((f) => f.name === 'tenantId'));
const keyOf = (name: string) => name[0].toLowerCase() + name.slice(1);

let app: INestApplication;
let tenantDb: PrismaService;
let db: PrismaClient;
let server: ReturnType<INestApplication['getHttpServer']>;
const jobs: Array<{ name: string; tenantId: string; data: any }> = [];

interface Site {
  id: string;
  host: string;
  mark: string;
  /** One row of every table. */
  rows: Record<string, string>;
  customer: string;
}

/** Fills every table with one row, all of it recognisable by `mark`. */
async function fill(tenantId: string, mark: string): Promise<Record<string, string>> {
  const rows: Record<string, string> = {};
  const waiting = [...tenantModels];
  while (waiting.length) {
    const next = waiting.findIndex((model) =>
      model.fields.every((f) => !f.relationFromFields?.length || !f.isRequired || f.type.startsWith('Tenant') || f.type === model.name || rows[f.type]),
    );
    const [model] = waiting.splice(next, 1);
    const data: Record<string, unknown> = { tenantId };
    const foreign = new Map(model.fields.flatMap((f) => (f.relationFromFields ?? []).map((from) => [from, f.type] as const)));
    for (const field of model.fields) {
      const { name, type, kind, isId, isList, isRequired, hasDefaultValue } = field;
      if (kind === 'object' || name === 'tenantId' || isList || name === 'deletedAt') continue;
      if (foreign.has(name)) {
        if (rows[foreign.get(name)!]) data[name] = rows[foreign.get(name)!];
        continue;
      }
      if (isId && type === 'BigInt') continue;
      if (isId) data[name] = randomUUID();
      else if (type === 'String') data[name] = /timezone/i.test(name) ? 'UTC' : /currency/i.test(name) ? 'USD' : /country/i.test(name) ? 'US' : /language|locale/i.test(name) ? 'en' : /email/i.test(name) ? `${mark}@test.invalid`.toLowerCase() : `${mark}-${name}`.slice(0, 40);
      else if (!isRequired || hasDefaultValue) continue;
      else if (kind === 'enum') data[name] = Prisma.dmmf.datamodel.enums.find((e) => e.name === type)!.values[0].name;
      else if (type === 'DateTime') data[name] = new Date(Date.now() + 48 * HOUR);
      else if (type === 'Json') data[name] = { note: mark };
      else if (type === 'Boolean') data[name] = true;
      else data[name] = 1;
    }
    if (model.name === 'User') Object.assign(data, { status: 'ACTIVE', emailVerifiedAt: new Date(), twoFactorSecret: null, passwordHash: null });
    if (model.name === 'Consultant') Object.assign(data, { verificationStatus: 'VERIFIED', isAvailable: true });
    if (model.name === 'Appointment') Object.assign(data, { status: 'CONFIRMED', endsAt: new Date(Date.now() + 49 * HOUR) });
    const row = await (db as any)[keyOf(model.name)].create({ data });
    rows[model.name] = String(row.id);
  }
  return rows;
}

async function person(tenantId: string, role: 'USER' | 'CONSULTANT' | 'ADMIN' | 'SUPER_ADMIN' = 'USER') {
  const email = `p-${randomUUID().slice(0, 8)}-${run}@test.invalid`;
  const { id } = await db.user.create({
    data: { tenantId, email, firstName: 'Some', lastName: 'Body', role, status: 'ACTIVE', emailVerifiedAt: new Date(), twoFactorEnabled: true },
  });
  return id;
}

async function tenant(parentPath = '/', parentId: string | null = null) {
  const id = randomUUID();
  const slug = `d-${run}-${id.slice(0, 6)}`;
  await db.tenant.create({ data: { id, parentId, path: `${parentPath}${id}/`, name: `Tenant ${slug}`, slug, status: 'LIVE' } });
  await db.tenantPermission.createMany({
    data: AREAS.map(({ id: area, levels }) => ({ tenantId: id, area, level: levels[levels.length - 1], canDelegate: true, limits: {} })),
  });
  return { id, host: `${slug}.platform.test`, path: `${parentPath}${id}/` };
}

async function site(parentPath?: string, parentId?: string): Promise<Site & { path: string }> {
  const made = await tenant(parentPath, parentId);
  const mark = `VICTIM${made.id.slice(0, 8)}`;
  const rows = await fill(made.id, mark);
  return { ...made, mark, rows, customer: rows.User };
}

const member = async (tenantId: string, role: 'OWNER' | 'ADMIN' = 'OWNER') => {
  const userId = await person(MAIN_TENANT_ID);
  const { id } = await db.tenantMember.create({ data: { tenantId, userId, role } });
  return { userId, memberId: id };
};

const tokenOf = (userId: string) => app.get(JwtService, { strict: false }).sign(
  { sub: userId, jti: randomUUID() },
  { secret: app.get(ConfigService).getOrThrow('jwt.accessSecret'), issuer: app.get(ConfigService).get('jwt.issuer'), audience: app.get(ConfigService).get('jwt.audience'), expiresIn: '1h' },
);

interface As { host?: string; user?: string; tenant?: string }
function call(method: string, path: string, { host = 'platform.test', user, tenant: acting }: As, body?: object) {
  const call = (request(server) as any)[method](`/api/v1${path}`).set('Host', host);
  if (user) call.set('Authorization', `Bearer ${tokenOf(user)}`);
  if (acting) call.set('X-Tenant', acting);
  return (method === 'get' || body === undefined ? call : call.send(body)) as request.Test;
}

/** A fingerprint of everything a tenant has. */
async function fingerprint(tenantId: string) {
  const result: Record<string, string> = {};
  for (const { dbName, name } of tenantModels) {
    const [{ print }] = await db.$queryRawUnsafe<Array<{ print: string }>>(
      `SELECT count(*) || ' ' || coalesce(md5(string_agg(t::text, '|' ORDER BY id)), '') AS print FROM "${dbName ?? name}" t WHERE tenant_id = $1`,
      tenantId,
    );
    result[name] = print;
  }
  return result;
}

/** Every method and path of the API, with what the documentation says about the body. */
let routes: Array<{ method: string; path: string; body: object }>;
function readRoutes() {
  const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
  const sample = (schema: any, depth = 0): unknown => {
    if (!schema || depth > 4) return undefined;
    if (schema.$ref) return sample((document.components!.schemas as any)[schema.$ref.split('/').pop()], depth + 1);
    if (schema.allOf) return sample(schema.allOf[0], depth);
    if (schema.example !== undefined) return schema.example;
    if (schema.enum) return schema.enum[0];
    if (schema.type === 'object') return Object.fromEntries(Object.entries(schema.properties ?? {}).map(([key, value]) => [key, sample(value, depth + 1)]));
    if (schema.type === 'array') return [sample(schema.items, depth + 1)];
    if (schema.type === 'number') return schema.minimum ?? 1;
    if (schema.type === 'boolean') return true;
    return schema.format === 'date-time' ? new Date(Date.now() + 72 * HOUR).toISOString() : 'some text';
  };
  return Object.entries(document.paths).flatMap(([path, item]) =>
    Object.entries(item).map(([method, operation]: [string, any]) => ({
      method,
      path: path.replace('/api/v1', ''),
      body: (sample(operation.requestBody?.content?.['application/json']?.schema) ?? {}) as object,
    })),
  );
}

/** Ids of the other tenant, wherever a request can hold one. */
const withIds = (body: any, rows: Record<string, string>): any =>
  Array.isArray(body)
    ? body.map((item) => withIds(item, rows))
    : body && typeof body === 'object'
      ? Object.fromEntries(
          Object.entries(body).map(([key, value]) => {
            const model = /^(.+)Id$/.exec(key)?.[1];
            const id = model && (rows[model[0].toUpperCase() + model.slice(1)] ?? rows.User);
            return [key, id ?? withIds(value, rows)];
          }),
        )
      : body;

/** Calls every route with every id of `target`; returns what went wrong and how many answers named the target. */
async function tryEverything(as: As[], target: Site) {
  const ids = [...new Set(Object.values(target.rows))];
  const calls = routes.flatMap(({ method, path, body }) => {
    const paths = path.includes('{') ? ids.map((id) => path.replace(/\{[^}]+\}/g, id)) : [path];
    return as.flatMap((who) => paths.map((at) => ({ who, method, at, path, body: withIds(body, target.rows) })));
  });
  const leaks: string[] = [];
  const failures: string[] = [];
  const succeeded = new Set<string>();
  const work = async () => {
    for (let next = calls.pop(); next; next = calls.pop()) {
      const { who, method, at, path, body } = next;
      const answer = await call(method, at, who, body);
      const text = `${answer.text ?? ''}${Buffer.isBuffer(answer.body) ? answer.body.toString() : ''}${JSON.stringify(answer.headers)}`;
      const name = `${method} ${path}`;
      if (text.toLowerCase().includes(target.mark.toLowerCase())) leaks.push(name);
      if (answer.status >= 500 && answer.status !== 503) failures.push(`${name}: ${answer.status}`);
      if (answer.status < 300) succeeded.add(name);
    }
  };
  await Promise.all(Array.from({ length: 8 }, work));
  return { leaks: [...new Set(leaks)].sort(), failures: [...new Set(failures)].sort(), succeeded };
}

beforeAll(async () => {
  const redis = new Map<string, string>();
  const noWorker = { process: jest.fn() };
  const record = (name: string) => jest.fn(async (data: any) => {
    const { currentTenantId } = jest.requireActual('../src/database/tenant-scope');
    jobs.push({ name, tenantId: currentTenantId(), data });
  });
  const queue = new Proxy({} as Record<string, unknown>, {
    get: (made, name: string) => (/^(add|schedule|cancel|reschedule)/.test(String(name)) ? (made[name] ??= record(name)) : undefined),
  });
  const module = await ['appointment-reminders', 'payment-retry', 'notifications', 'document-processing', 'analytics', 'search-indexing'].reduce(
    (builder, name) => builder.overrideProvider(getQueueToken(name)).useValue({}),
    Test.createTestingModule({ imports: [AppModule] }),
  )
    .overrideProvider(RedisService).useValue({
      get: async (key: string) => redis.get(key) ?? null,
      set: async (key: string, value: string) => void redis.set(key, value),
      setex: async (key: string, _: number, value: string) => void redis.set(key, value),
      del: async (key: string) => void redis.delete(key),
      ttl: async () => -1,
      take: async (key: string) => {
        const value = redis.get(key) ?? null;
        redis.delete(key);
        return value;
      },
      increment: async (key: string) => {
        if (!key.startsWith('codes:')) return 1;
        redis.set(key, String(Number(redis.get(key) ?? 0) + 1));
        return Number(redis.get(key));
      },
      ping: async () => 'PONG',
      publish: async () => undefined,
      subscribe: async () => undefined,
      on: () => undefined,
    })
    .overrideProvider(QueueService).useValue(queue)
    .overrideProvider(ThrottlerStorage).useValue({ increment: async () => ({ totalHits: 1, timeToExpire: 1, isBlocked: false, timeToBlockExpire: 0 }) })
    .overrideProvider(AnalyticsProcessor).useValue(noWorker)
    .overrideProvider(SearchIndexingProcessor).useValue(noWorker)
    .overrideProvider(AppointmentReminderProcessor).useValue(noWorker)
    .overrideProvider(PaymentRetryProcessor).useValue(noWorker)
    .overrideProvider(NotificationProcessor).useValue(noWorker)
    .overrideProvider(DocumentProcessor).useValue(noWorker)
    .compile();
  app = module.createNestApplication({ logger: false, rawBody: true });
  app.use(cookieParser());
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, transformOptions: { enableImplicitConversion: true } }));
  app.useGlobalFilters(new GlobalExceptionFilter());
  await app.init();
  await app.listen(0);
  server = app.getHttpServer();
  tenantDb = app.get(PrismaService);
  db = tenantDb.platform;
  routes = readRoutes();
});

afterAll(async () => {
  const tenants = await db.tenant.findMany({ where: { slug: { startsWith: `d-${run}` } } });
  const ids = tenants.map(({ id }) => id);
  const mine = (await db.user.findMany({ where: { email: { endsWith: `${run}@test.invalid` } }, select: { id: true } })).map(({ id }) => id);
  // Referring rows first; what is still referred to waits for the next round.
  let left = [...tenantModels];
  for (let round = 0; left.length && round < 10; round++) {
    const failed: typeof left = [];
    for (const model of left) {
      const toUser = model.fields.filter(({ type }) => type === 'User').flatMap(({ relationFromFields }) => relationFromFields ?? []);
      const where = { OR: [{ tenantId: { in: ids } }, ...toUser.map((field) => ({ [field]: { in: mine } }))] };
      await (db as any)[keyOf(model.name)].deleteMany({ where }).catch(() => failed.push(model));
    }
    left = failed;
  }
  await db.tenantMember.deleteMany({ where: { user: { email: { endsWith: `${run}@test.invalid` } } } });
  await db.user.deleteMany({ where: { email: { endsWith: `${run}@test.invalid` } } });
  for (const { id } of tenants.sort((a, b) => b.path.length - a.path.length)) await db.tenant.delete({ where: { id } });
  await app.close();
  rmSync(directory, { recursive: true });
});

describe('the database', () => {
  it('shows a tenant its own rows only, table by table', async () => {
    const [mine, other] = [await site(), await site()];
    const before = await fingerprint(other.id);
    for (const { name, dbName } of tenantModels) {
      const table = `"${dbName ?? name}"`;
      await runInTenant({ tenantId: mine.id }, async () => {
        const seen = await tenantDb.$queryRawUnsafe<Array<{ tenant_id: string }>>(`SELECT tenant_id FROM ${table}`);
        expect([name, [...new Set(seen.map((row) => row.tenant_id))]]).toEqual([name, [mine.id]]);
        // Also when it is asked for by name.
        const model = (tenantDb as any)[keyOf(name)];
        const id = name === 'AuditLog' ? BigInt(other.rows[name]) : other.rows[name];
        expect(await model.findUnique({ where: { id } })).toBeNull();
        expect(await model.findMany({ where: { id: { in: [id] } } })).toEqual([]);
        expect((await model.findMany({ where: { tenantId: other.id } })).every((row: any) => row.tenantId === mine.id)).toBe(true);
        if (name === 'AuditLog') {
          await expect(tenantDb.$executeRawUnsafe(`DELETE FROM ${table}`)).rejects.toThrow('permission denied');
          return;
        }
        expect(await tenantDb.$executeRawUnsafe(`UPDATE ${table} SET tenant_id = tenant_id WHERE tenant_id = $1`, other.id)).toBe(0);
        expect(await tenantDb.$executeRawUnsafe(`DELETE FROM ${table} WHERE tenant_id = $1`, other.id)).toBe(0);
        // Nor can a row be handed over.
        await expect(tenantDb.$executeRawUnsafe(`UPDATE ${table} SET tenant_id = $1`, other.id)).rejects.toThrow();
      });
    }
    expect(await fingerprint(other.id)).toEqual(before);
  });

  it('has the other barrier in the application, which holds by itself', async () => {
    const [mine, other] = [await site(), await site()];
    const tables = tenantModels.map(({ name, dbName }) => `"${dbName ?? name}"`);
    for (const table of tables) await db.$executeRawUnsafe(`ALTER TABLE ${table} DISABLE ROW LEVEL SECURITY`);
    try {
      await runInTenant({ tenantId: mine.id }, async () => {
        const raw = await tenantDb.$queryRaw<Array<{ count: bigint }>>`SELECT count(*) FROM users WHERE tenant_id = ${other.id}`;
        expect(Number(raw[0].count)).toBeGreaterThan(0); // The first barrier really is down.
        for (const { name } of tenantModels) {
          const model = (tenantDb as any)[keyOf(name)];
          const id = name === 'AuditLog' ? BigInt(other.rows[name]) : other.rows[name];
          expect(await model.findUnique({ where: { id } })).toBeNull();
          expect(await model.findFirst({ where: { id } })).toBeNull();
          expect((await model.findMany()).every((row: any) => row.tenantId === mine.id)).toBe(true);
          await tenantDb.$transaction(async (tx) => expect(await (tx as any)[keyOf(name)].findFirst({ where: { id } })).toBeNull());
          if (name !== 'AuditLog') expect((await model.deleteMany({ where: { id } })).count).toBe(0);
        }
      });
    } finally {
      for (const table of tables) await db.$executeRawUnsafe(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
    }
  });

  it('refuses links to rows of another tenant', async () => {
    const [mine, other] = [await site(), await site()];
    let tried = 0;
    for (const model of tenantModels) {
      for (const field of model.fields) {
        const from = field.relationFromFields?.[0];
        if (!from || field.type.startsWith('Tenant') || (model.name === 'AuditLog' && from === 'userId')) continue;
        const id = model.name === 'AuditLog' ? BigInt(mine.rows[model.name]) : mine.rows[model.name];
        // As the platform, for whom nothing is hidden: the link itself is what is refused.
        await expect((db as any)[keyOf(model.name)].update({ where: { id }, data: { [from]: other.rows[field.type] } })).rejects.toThrow();
        tried++;
      }
    }
    expect(tried).toBeGreaterThan(30);
  });

  it('does nothing at all without a tenant', async () => {
    await expect(tenantDb.user.findMany()).rejects.toThrow('No tenant is set');
    await expect(tenantDb.$queryRaw`SELECT 1`).rejects.toThrow('No tenant is set');
    await expect(tenantDb.$transaction(async () => 1)).rejects.toThrow('No tenant is set');
    await expect(db.user.create({ data: { email: `x-${run}@test.invalid`, firstName: 'No', lastName: 'Tenant' } })).rejects.toThrow();
  });
});

describe('every address of the API', () => {
  it('gives nothing of another tenant to its neighbours, and changes nothing there', async () => {
    const target = await site();
    const neighbour = await site();

    // The test can only be trusted if it notices what the target's own people see.
    const reads = routes.filter(({ method }) => method === 'get');
    const all = routes;
    routes = reads;
    const own = await tryEverything([{ host: target.host, user: target.customer }], target);
    routes = all;
    expect(own.leaks.length).toBeGreaterThan(12);

    const before = await fingerprint(target.id); // Their own look is in their audit log.
    const consultant = neighbour.customer; // Has a consultant profile.
    const { leaks, failures, succeeded } = await tryEverything(
      [
        { host: neighbour.host, user: consultant },
        { host: neighbour.host, user: await person(neighbour.id) },
        { host: neighbour.host },
        { user: await person(MAIN_TENANT_ID, 'ADMIN') },
      ],
      target,
    );
    expect({ leaks, failures }).toEqual({ leaks: [], failures: [] });
    expect(succeeded.size).toBeGreaterThan(40);
    expect(await fingerprint(target.id)).toEqual(before);
  });

  it('refuses the data of a tenant to everybody who only manages others, or manages it from above', async () => {
    // Four levels: the target is the lowest.
    const levels = [await tenant()];
    for (let i = 0; i < 2; i++) levels.push(await tenant(levels[i].path, levels[i].id));
    const target = await site(levels[2].path, levels[2].id);
    const sibling = await tenant(levels[2].path, levels[2].id);
    const managers = [levels[0].id, levels[1].id, levels[2].id, sibling.id];
    const actors: string[] = [await person(MAIN_TENANT_ID), await person(MAIN_TENANT_ID, 'ADMIN'), await person(MAIN_TENANT_ID, 'SUPER_ADMIN')];
    for (const id of managers) actors.push((await member(id)).userId);
    const before = await fingerprint(target.id);

    const all = routes;
    // A tenant itself may be seen from above; that is tested in tenants.db-spec.ts.
    routes = routes.filter(({ path }) => !path.startsWith('/tenants'));
    const { leaks, failures } = await tryEverything(actors.map((user) => ({ user, tenant: target.id })), target);
    routes = all;
    expect({ leaks, failures }).toEqual({ leaks: [], failures: [] });
    expect(await fingerprint(target.id)).toEqual(before);
  });
});

describe('managing the data of a tenant', () => {
  const readable: Record<string, string> = {
    customers: '/admin/users',
    consultants: '/admin/kyc',
    payments: '/admin/payments',
    payouts: '/admin/payouts',
    reports: '/admin/overview',
    activity: '/admin/audit-logs',
  };

  it('opens exactly the areas that an Admin was given', async () => {
    const target = await site();
    const { userId, memberId } = await member(target.id, 'ADMIN');
    const as = { user: userId, tenant: target.id };
    for (const given of Object.keys(readable)) {
      await db.tenantMemberPermission.deleteMany({ where: { memberId } });
      await db.tenantMemberPermission.create({ data: { memberId, area: given, level: 'VIEW' } });
      for (const [area, path] of Object.entries(readable)) {
        expect([given, area, (await call('get', path, as)).status]).toEqual([given, area, area === given ? 200 : 403]);
      }
    }
    // To look is not to change.
    await db.tenantMemberPermission.deleteMany({ where: { memberId } });
    await db.tenantMemberPermission.create({ data: { memberId, area: 'customers', level: 'VIEW' } });
    const suspend = () => call('patch', `/admin/users/${target.customer}/status`, as, { status: 'SUSPENDED' });
    expect((await call('get', '/admin/users', as)).text).toContain(target.mark);
    expect((await suspend()).status).toBe(403);
    await db.tenantMemberPermission.updateMany({ where: { memberId }, data: { level: 'CHANGE' } });
    expect((await suspend()).status).toBe(200);
    // It is written down in the tenant, with who did it.
    expect(await db.auditLog.count({ where: { tenantId: target.id, userId } })).toBeGreaterThan(0);
  });

  it('is only for what belongs to a tenant, only at the main address, and only with two-factor', async () => {
    const target = await site();
    const { userId } = await member(target.id);
    const as = { user: userId, tenant: target.id };
    expect((await call('get', '/admin/users', as)).status).toBe(200);
    expect((await call('get', '/admin/users', { user: userId })).status).toBe(403);
    for (const path of ['/admin/settings', '/users/me', '/notifications']) expect((await call('get', path, as)).status).toBe(403);
    expect((await call('post', `/admin/users/${target.customer}/impersonate`, as, {})).status).toBe(403);
    expect((await call('get', '/admin/users', { ...as, tenant: 'nonsense' })).status).toBe(400);
    await db.user.update({ where: { id: target.customer }, data: { twoFactorEnabled: true } });
    const elsewhere = await call('get', '/admin/users', { user: target.customer, host: target.host, tenant: target.id });
    expect([elsewhere.status, elsewhere.text]).toEqual([403, expect.stringContaining('main address')]);
    await db.user.update({ where: { id: userId }, data: { twoFactorEnabled: false } });
    expect((await call('get', '/admin/users', as)).status).toBe(403);
  });

  it('takes a permission from a whole branch, four levels deep, on the next request', async () => {
    const levels = [await tenant()];
    for (let i = 0; i < 3; i++) levels.push(await tenant(levels[i].path, levels[i].id));
    const owners: As[] = [];
    for (const { id } of levels) owners.push({ user: (await member(id)).userId, tenant: id });
    const statuses = async () => Promise.all(owners.map(async (as) => (await call('get', '/admin/users', as)).status));
    expect(await statuses()).toEqual([200, 200, 200, 200]);
    const top = { where: { tenantId: levels[0].id, area: 'customers' } };
    await db.tenantPermission.updateMany({ ...top, data: { level: 'HIDDEN' } });
    expect(await statuses()).toEqual([403, 403, 403, 403]);
    await db.tenantPermission.updateMany({ ...top, data: { level: 'CHANGE' } });
    await db.tenant.update({ where: { id: levels[1].id }, data: { status: 'CLOSED' } });
    expect(await statuses()).toEqual([200, 404, 404, 404]);
  });

  it('asks the Super Admin for a reason, for every tenant and again after some hours', async () => {
    const [target, other] = [await site(), await site()];
    const boss = await person(MAIN_TENANT_ID, 'SUPER_ADMIN');
    const look = async (tenantId: string) => (await call('get', '/admin/users', { user: boss, tenant: tenantId })).status;
    expect(await look(target.id)).toBe(403);
    expect((await call('post', `/tenants/${target.id}/visits`, { user: boss }, { reason: '' })).status).toBe(400);
    expect((await call('post', `/tenants/${target.id}/visits`, { user: boss }, { reason: 'A customer called' })).status).toBe(200);
    expect(await look(target.id)).toBe(200);
    expect(await look(other.id)).toBe(403);
    const { userId } = await member(target.id);
    const history = await call('get', `/tenants/${target.id}/history?page=1`, { user: userId });
    expect(history.text).toContain('A customer called');
    await db.auditLog.updateMany({ where: { entityId: target.id, action: 'TENANT_VISITED' }, data: { createdAt: new Date(Date.now() - 9 * HOUR) } });
    expect(await look(target.id)).toBe(403);
    expect((await call('post', `/tenants/${target.id}/visits`, { user: userId }, { reason: 'I own it' })).status).toBe(403);
  });

  it('shows somebody above the totals, without a name', async () => {
    const top = await tenant();
    const target = await site(top.path, top.id);
    const { userId } = await member(top.id);
    const { body, text, status } = await call('get', `/tenants/${top.id}/totals`, { user: userId });
    expect(status).toBe(200);
    expect(JSON.stringify(body)).toContain(target.id);
    expect((body.data ?? body).items.find((row: any) => row.id === target.id)).toMatchObject({ accounts: 1, consultants: 1, bookings: 1 });
    expect(text).not.toContain(target.mark);
    // Not the other way round.
    const below = await member(target.id);
    expect((await call('get', `/tenants/${top.id}/totals`, { user: below.userId })).status).toBe(404);
  });
});

describe('the site of a tenant', () => {
  const account = (email: string) => ({
    email, password: 'Long-enough-1!', firstName: 'New', lastName: 'Person', consentTerms: true, consentPrivacy: true,
  });

  it('comes from the address, and is there only while the tenant is live', async () => {
    const parent = await tenant();
    const { id, host } = await tenant(parent.path, parent.id);
    const status = async (at: string) => (await call('get', '/consultants', { host: at })).status;
    expect(await status(host)).toBe(200);
    expect(await status(host.toUpperCase() + ':443')).toBe(200);
    expect(await status(`no-such-${run}.platform.test`)).toBe(404);
    expect(await status('somewhere-else.example')).toBe(404);
    expect(await status(`deep.${host}`)).toBe(404);
    await db.tenantDomain.create({ data: { tenantId: id, host: `own-${run}.example`, proof: 'x' } });
    expect(await status(`own-${run}.example`)).toBe(404); // Claimed, but not proven.
    await db.tenantDomain.updateMany({ where: { tenantId: id }, data: { verifiedHost: `own-${run}.example`, verifiedAt: new Date() } });
    expect(await status(`own-${run}.example`)).toBe(200);
    await db.tenant.update({ where: { id: parent.id }, data: { status: 'PAUSED' } });
    expect(await status(host)).toBe(503);
    await db.tenant.update({ where: { id: parent.id }, data: { status: 'CLOSED' } });
    expect(await status(host)).toBe(404);
    expect((await call('get', '/health', { host: 'any-name.example' })).status).toBe(200);
  });

  it('has accounts of its own: the same address can sign up on two, and neither knows', async () => {
    const [a, b] = [await tenant(), await tenant()];
    const data = account(`same-${run}@test.invalid`);
    const first = await call('post', '/auth/register', { host: a.host }, data);
    expect([first.status, first.text]).toEqual([201, expect.any(String)]);
    expect((await call('post', '/auth/register', { host: b.host }, { ...data, password: 'Another-long-2!' })).status).toBe(201);
    expect((await call('post', '/auth/register', { host: a.host }, data)).status).toBe(409);

    const login = async (host: string, password: string) => (await call('post', '/auth/login', { host }, { email: data.email, password })).status;
    expect(await login(a.host, data.password)).toBeLessThan(300);
    expect(await login(b.host, data.password)).toBe(401);
    expect(await login('platform.test', data.password)).toBe(401);

    // A session counts on its own site only.
    const { id } = await db.user.findFirstOrThrow({ where: { tenantId: a.id, email: data.email } });
    expect((await call('get', '/users/me', { host: a.host, user: id })).status).toBe(200);
    expect((await call('get', '/users/me', { host: b.host, user: id })).status).toBe(401);
    expect((await call('get', '/users/me', { user: id })).status).toBe(401);
    // Links in messages lead to the site that was signed up on.
    const links = jobs.filter(({ tenantId }) => tenantId === a.id).map(({ data }) => JSON.stringify(data)).join();
    expect(links).toContain(`http://${a.host}/verify-email`);
  });

  it('keeps files apart, also through an upload', async () => {
    const target = await site();
    const answer = await call('post', '/documents/upload', { host: target.host, user: target.customer }).attach('file', Buffer.from('%PDF-1.4 hello'), { filename: 'a.pdf', contentType: 'application/pdf' });
    expect([answer.status, answer.text]).toEqual([201, expect.any(String)]);
    const stored = await db.document.findFirstOrThrow({ where: { tenantId: target.id, storageKey: { startsWith: target.id } } });
    expect(stored.ownerId).toBe(target.customer);
    const other = await site();
    expect((await call('get', `/documents/${stored.id}/download`, { host: other.host, user: other.customer })).status).toBe(404);
  });
});

describe('work that no visitor started', () => {
  it('is done for every tenant, in its own name', async () => {
    const sites = [await site(), await site()];
    for (const { rows } of sites) {
      await db.payment.updateMany({ where: { appointmentId: rows.Appointment }, data: { status: 'FAILED' } });
      await db.appointment.update({ where: { id: rows.Appointment }, data: { status: 'PENDING', createdAt: new Date(Date.now() - 24 * HOUR) } });
    }
    jobs.length = 0;
    await app.get(AppointmentsService).releaseUnpaidAppointments();
    for (const { id, rows } of sites) {
      expect((await db.appointment.findUniqueOrThrow({ where: { id: rows.Appointment } })).status).toBe('CANCELLED');
      const told = jobs.filter(({ data }) => data?.userId === rows.User);
      expect(told.length).toBeGreaterThan(0);
      expect(told.every((job) => job.tenantId === id)).toBe(true);
    }
  });

  it('handles an event of a payment service in the tenant of the payment', async () => {
    const { id, rows, host } = await site();
    const externalId = `ext-${randomUUID()}`;
    await db.payment.update({ where: { id: rows.Payment }, data: { status: 'PENDING', paymentGateway: 'STRIPE', gatewayPaymentId: externalId, platformFee: 0 } });
    await db.appointment.update({ where: { id: rows.Appointment }, data: { status: 'PENDING' } });
    const { amount, currency } = await db.payment.findUniqueOrThrow({ where: { id: rows.Payment } });
    const provider = {
      readWebhook: async () => ({ id: externalId, type: 'paid', externalId }),
      getState: async () => ({ status: 'paid', chargeId: `ch-${run}`, amount, currency }),
    };
    jest.spyOn(app.get(PaymentProviderRegistryService), 'get').mockReturnValue(provider as never);
    jobs.length = 0;
    // At any other address nobody knows this payment.
    const elsewhere = await call('post', '/payments/webhooks/stripe', { host: (await tenant()).host }, {});
    expect(elsewhere.text).toContain('"matched":false');
    const answer = await call('post', '/payments/webhooks/stripe', { host }, {});
    expect([answer.status, answer.text]).toEqual([expect.any(Number), expect.stringContaining('"matched":true')]);
    expect((await db.payment.findUniqueOrThrow({ where: { id: rows.Payment } })).status).toBe('SUCCEEDED');
    const told = jobs.filter(({ data }) => data?.userId === rows.User);
    expect(told.length).toBeGreaterThan(0);
    expect(told.every((job) => job.tenantId === id)).toBe(true);
    await db.webhookEvent.deleteMany({ where: { eventId: { endsWith: externalId } } });
  });
});

describe('addresses and service keys', () => {
  const save = (user: string, id: string, changes: object) => call('patch', `/tenants/${id}/services`, { user }, { changes });
  const google = { 'oauth.googleClientId': 'their-client', 'oauth.googleClientSecret': 'their-secret' };

  it('gets a certificate only for addresses that have a site', async () => {
    const made = await tenant();
    const own = `own-${run}.example.com`;
    const ask = async (domain: string) => (await call('get', `/sites/certificate?domain=${domain}`, { host: 'backend:3001' })).status;
    expect(await ask('platform.test')).toBe(200);
    expect(await ask(made.host)).toBe(200);
    expect(await ask(own)).toBe(404);
    const domain = await db.tenantDomain.create({ data: { tenantId: made.id, host: own, proof: 'x' } });
    expect(await ask(own)).toBe(404); // Claimed is not proven.
    await db.tenantDomain.update({ where: { id: domain.id }, data: { verifiedHost: own, verifiedAt: new Date() } });
    expect(await ask(own)).toBe(200);
    for (const none of ['admin.platform.test', 'nobody.platform.test', '127.0.0.1', 'localhost', '']) expect([none, await ask(none)]).toEqual([none, 404]);
    await db.tenant.update({ where: { id: made.id }, data: { status: 'PAUSED' } });
    expect(await ask(own)).toBe(200);
    await db.tenant.update({ where: { id: made.id }, data: { status: 'CLOSED' } });
    expect(await ask(own)).toBe(404);
  });

  it('uses the main address in links, and only a confirmed one can be it', async () => {
    const made = await tenant();
    const { userId } = await member(made.id);
    const sites = app.get(TenantSites);
    const own = `main-${run}.example.com`;
    const domain = await db.tenantDomain.create({ data: { tenantId: made.id, host: own, proof: 'x' } });
    const choose = async (domainId: string | null) => (await call('put', `/tenants/${made.id}/main-address`, { user: userId }, { domainId })).status;
    expect(await choose(domain.id)).toBe(400);
    await db.tenantDomain.update({ where: { id: domain.id }, data: { verifiedHost: own, verifiedAt: new Date() } });
    expect((await sites.scopeOf(made.id)).siteUrl).toBe(`http://${made.host}`);
    expect(await choose(domain.id)).toBe(200);
    expect((await sites.scopeOf(made.id)).siteUrl).toBe(`http://${own}`);
    expect(await sites.addressesOf(made.id)).toEqual([`http://${own}`, `http://${made.host}`]);
    expect(await choose(null)).toBe(200);
    expect((await sites.scopeOf(made.id)).siteUrl).toBe(`http://${made.host}`);
  });

  it('signs in with Google by the keys and the address of the tenant', async () => {
    const made = await tenant();
    const other = await tenant();
    const { userId } = await member(made.id);
    const start = async (host: string) => new URL((await call('get', '/auth/oauth/google', { host })).headers.location);
    expect((await start(made.host)).search).toBe('?error=oauth_unavailable');
    const saved = await save(userId, made.id, google);
    expect(saved.status).toBe(200);
    expect(saved.text).not.toContain('their-secret');
    const to = await start(made.host);
    expect(to.host).toBe('accounts.google.com');
    expect(to.searchParams.get('client_id')).toBe('their-client');
    expect(to.searchParams.get('redirect_uri')).toBe(`http://${made.host}/api/v1/auth/oauth/google/callback`);
    expect((await start(other.host)).href).toBe(`http://${other.host}/login?error=oauth_unavailable`);
    expect((await start('platform.test')).searchParams.get('client_id')).toBe('platform-client');
    expect((await call('get', '/settings', { host: made.host })).text).toContain('"google":true');
    expect((await call('get', '/settings', { host: other.host })).text).toContain('"google":false');
    // Somebody who refuses at Google comes back to the site they started from.
    expect((await call('get', '/auth/oauth/google/callback?error=access_denied', { host: made.host })).headers.location).toBe(`http://${made.host}/login?error=oauth_failed`);
  });

  it('lets only members with the permission, and the Super Admin, near the keys', async () => {
    const top = await tenant();
    const made = await tenant(top.path, top.id);
    const owner = await member(made.id);
    const above = await member(top.id);
    const admin = await member(made.id, 'ADMIN');
    const stranger = await member((await tenant()).id);
    const boss = await person(MAIN_TENANT_ID, 'SUPER_ADMIN');
    const staff = await person(MAIN_TENANT_ID, 'ADMIN');
    const read = async (user: string) => (await call('get', `/tenants/${made.id}/services`, { user })).status;
    const statuses = await Promise.all([owner.userId, boss, above.userId, admin.userId, stranger.userId, staff].map(read));
    expect(statuses).toEqual([200, 200, 403, 403, 404, 404]);

    await db.tenantMemberPermission.create({ data: { memberId: admin.memberId, area: 'services', level: 'VIEW' } });
    expect(await read(admin.userId)).toBe(200);
    expect((await save(admin.userId, made.id, google)).status).toBe(403);
    expect((await call('post', `/tenants/${made.id}/services/test/stripe`, { user: admin.userId }, {})).status).toBe(403);
    expect((await save(above.userId, made.id, google)).status).toBe(403);
    expect(await db.tenantSetting.count({ where: { tenantId: made.id } })).toBe(0);

    // The rules of the whole platform are not theirs.
    expect((await save(owner.userId, made.id, { 'payment.platform_fee_percentage': 0 })).status).toBe(400);
    expect((await save(owner.userId, made.id, { 'payment.stripeSecretKey': 'sk_test_theirs' })).status).toBe(200);
    const stored = await db.tenantSetting.findFirstOrThrow({ where: { tenantId: made.id } });
    expect(JSON.stringify(stored)).not.toContain('sk_test_theirs');
    const history = await call('get', `/tenants/${made.id}/history`, { user: owner.userId });
    expect(history.text).toContain('"service":"Stripe","setting":"Secret key"');
    expect(history.text).not.toContain('sk_test_theirs');

    const gateways = (host: string) => runInTenant({ tenantId: host }, () => app.get(PaymentProviderRegistryService).getEnabledGateways());
    expect(gateways(made.id)).toEqual(['STRIPE']);
    expect(gateways(top.id)).toEqual([]);
    expect((await call('get', `/tenants/${MAIN_TENANT_ID}/services`, { user: boss })).status).toBe(400);
  });
});

describe('brand, legal texts and rules', () => {
  const change = (user: string, id: string, settings: object) => call('patch', `/tenants/${id}`, { user }, { settings });
  const permit = (tenantId: string, area: string, data: object) => db.tenantPermission.updateMany({ where: { tenantId, area }, data });
  const site = async (host: string) => JSON.parse((await call('get', '/settings', { host })).text);

  it('shows the brand of a tenant at its own address only', async () => {
    const [made, other] = [await tenant(), await tenant()];
    const { userId } = await member(made.id);
    expect((await change(userId, made.id, { 'brand.headline': 'Stars for all', 'brand.color': '#aa2200', 'legal.terms': '## Our terms' })).status).toBe(200);
    expect(await site(made.host)).toMatchObject({ headline: 'Stars for all', color: '#aa2200' });
    for (const host of [other.host, 'platform.test']) expect(JSON.stringify(await site(host))).not.toMatch(/Stars for all|aa2200/);
    const terms = async (host: string) => JSON.parse((await call('get', '/settings/legal/terms', { host })).text);
    const own = await terms(made.host);
    expect(own.text).toBe('## Our terms');
    expect(own.version).toMatch(/^\d{4}-\d\d-\d\dT.*Z$/); // The standard text has only a date.
    expect((await terms(other.host)).text).toBeNull();
    expect((await call('get', '/settings/legal/secrets', { host: made.host })).status).toBe(404);

    // Whoever signs up accepts that very version.
    const email = `new-${run}@test.invalid`;
    const signUp = { email, password: 'Sm0ke!Test-9472x', firstName: 'New', lastName: 'One', consentTerms: true, consentPrivacy: true };
    expect((await call('post', '/auth/register', { host: made.host }, signUp)).status).toBe(201);
    const consents = await db.consent.findMany({ where: { tenantId: made.id, user: { email } }, orderBy: { consentType: 'asc' } });
    expect(Object.fromEntries(consents.map(({ consentType, version }) => [consentType, version])).TERMS_OF_SERVICE).toBe(own.version);
    expect(await db.tenantLegalText.count({ where: { tenantId: made.id, text: '## Our terms' } })).toBe(1);

    const history = await call('get', `/tenants/${made.id}/history`, { user: userId });
    expect(history.text).toContain('"Own text":"(12 characters)"');
  });

  it('changes nothing without the permission, and waits for approval where only that is allowed', async () => {
    const top = await tenant();
    const made = await tenant(top.path, top.id);
    const [above, owner, stranger] = [await member(top.id), await member(made.id), await member((await tenant()).id)];
    const colour = { 'brand.color': '#123456' };
    expect((await change(stranger.userId, made.id, colour)).status).toBe(404);
    expect((await call('get', `/tenants/${made.id}/settings`, { user: stranger.userId })).status).toBe(404);

    await permit(made.id, 'brand', { level: 'HIDDEN' });
    expect((await change(owner.userId, made.id, colour)).status).toBe(403);
    expect((await call('get', `/tenants/${made.id}/settings`, { user: owner.userId })).text).not.toContain('brand.color');

    await permit(made.id, 'brand', { level: 'PROPOSE' });
    expect((await change(owner.userId, made.id, colour)).text).toContain('"proposed":true');
    expect((await site(made.host)).color).toBeNull();
    const { id } = await db.tenantProposal.findFirstOrThrow({ where: { tenantId: made.id } });
    expect((await call('get', `/tenants/${made.id}`, { user: above.userId })).text).toContain('"label":"Main colour","type":"color","value":"#123456"');
    expect((await call('post', `/tenants/${made.id}/proposals/${id}`, { user: above.userId }, { approve: true })).status).toBe(200);
    expect((await site(made.host)).color).toBe('#123456');

    // A service key is no matter of the brand.
    await permit(made.id, 'services', { level: 'HIDDEN' });
    expect((await change(owner.userId, made.id, { 'payment.stripeSecretKey': 'sk_x' })).status).toBe(400);
  });

  it('keeps the commission within the limit of the tenant and those above it', async () => {
    const top = await tenant();
    const made = await tenant(top.path, top.id);
    const { userId } = await member(made.id);
    await permit(top.id, 'rules', { limits: { maxCommission: 20 } });
    expect((await change(userId, made.id, { 'payment.platform_fee_percentage': 25 })).status).toBe(403);
    expect((await change(userId, made.id, { 'payment.platform_fee_percentage': 20 })).status).toBe(200);
    expect((await call('get', `/tenants/${made.id}/settings`, { user: userId })).text).toContain('"value":20');
  });

  it('frees unpaid times after as long as each tenant decided', async () => {
    const [quick, slow] = [await tenant(), await tenant()];
    const ids: string[] = [];
    for (const [index, { id }] of [quick, slow].entries()) {
      const rows = await fill(id, `HOLD${index}`);
      ids.push(rows.Appointment);
      await db.payment.deleteMany({ where: { tenantId: id } }).catch(() => db.payment.updateMany({ where: { tenantId: id }, data: { status: 'FAILED' } }));
      await db.appointment.update({ where: { id: rows.Appointment }, data: { status: 'PENDING', createdAt: new Date(Date.now() - 12 * 60_000) } });
    }
    const owner = await member(quick.id);
    expect((await change(owner.userId, quick.id, { 'appointment.payment_hold_minutes': 10 })).status).toBe(200);
    await app.get(AppointmentsService).releaseUnpaidAppointments();
    const states = await Promise.all(ids.map(async (id) => (await db.appointment.findUniqueOrThrow({ where: { id } })).status));
    expect(states).toEqual(['CANCELLED', 'PENDING']);
  });
});

describe('fields, pages and menus', () => {
  const change = (user: string, id: string, settings: object) => call('patch', `/tenants/${id}`, { user }, { settings });
  const consultant = async (tenantId: string, domain: string) => {
    const userId = await person(tenantId, 'CONSULTANT');
    return (await db.consultant.create({ data: { tenantId, userId, domain, hourlyRate: 10, consultationFee: 0, currency: 'USD', verificationStatus: 'VERIFIED' } })).id;
  };
  const tax = { id: 'TAX', name: 'Tax', questions: ['Which year?'], needsLicence: true };

  it('offers a field that nobody programmed, from the list to the booking', async () => {
    const [made, other] = [await tenant(), await tenant()];
    const owner = await member(made.id);
    expect((await change(owner.userId, made.id, { 'fields.list': [tax] })).status).toBe(200);
    const expert = await consultant(made.id, 'TAX');
    const lawyer = await consultant(made.id, 'LEGAL');
    const customer = await person(made.id);

    const list = async (host: string, query = '') => (await call('get', `/consultants${query}`, { host })).text;
    expect(await list(made.host)).toContain(expert);
    expect(await list(made.host)).not.toContain(lawyer);
    expect(await list(made.host, '?domain=LEGAL')).not.toContain(lawyer);
    expect((await call('get', `/consultants/${lawyer}`, { host: made.host })).status).toBe(404);
    expect((await call('get', `/consultants/${expert}`, { host: made.host })).status).toBe(200);

    const scheduledAt = new Date(Date.now() + 72 * HOUR);
    scheduledAt.setUTCHours(10, 0, 0, 0);
    await db.consultantAvailability.createMany({
      data: [expert, lawyer].flatMap((consultantId) =>
        Array.from({ length: 7 }, (_, dayOfWeek) => ({ tenantId: made.id, consultantId, dayOfWeek, startTime: new Date('1970-01-01T00:00:00Z'), endTime: new Date('1970-01-01T23:30:00Z') })),
      ),
    });
    const book = (consultantId: string, more: object = {}) => call('post', '/appointments', { host: made.host, user: customer }, { consultantId, scheduledAt, ...more });
    expect((await book(lawyer)).text).toContain('not offered here');
    expect((await book(expert)).text).toContain('Please answer this: Which year?');
    const booked = await book(expert, { answers: ['2025'] });
    expect([booked.status, booked.text]).toEqual([201, expect.any(String)]);
    expect(await db.appointment.findFirst({ where: { consultantId: expert } })).toMatchObject({ domain: 'TAX', notes: 'Which year?\n2025' });

    // Applying asks for the licence, and only for fields that are there.
    const application = { bio: 'x'.repeat(60), yearsOfExperience: 3, consultationFee: 10, currency: 'USD' };
    const apply = (host: string, tenantUser: string, more: object) => call('post', '/consultants', { host, user: tenantUser }, { ...application, ...more });
    const applicant = await person(made.id);
    expect((await apply(made.host, applicant, { domain: 'LEGAL' })).text).toContain('not offered here');
    expect((await apply(made.host, applicant, { domain: 'TAX' })).text).toContain('licence number');
    expect((await apply(made.host, applicant, { domain: 'TAX', licenseNumber: '1' })).status).toBe(201);
    expect((await apply(other.host, await person(other.id), { domain: 'TAX', licenseNumber: '1' })).text).toContain('not offered here');

    // Switched off, it is gone for visitors, and the booking stays.
    await change(owner.userId, made.id, { 'fields.list': [{ ...tax, isOn: false }] });
    expect(await list(made.host)).not.toContain(expert);
    expect((await book(expert, { answers: ['2025'] })).text).toContain('not offered here');
    expect((await call('get', '/appointments', { host: made.host, user: customer })).text).toContain('TAX');
  });

  it('has the astrology tools only where a field uses them', async () => {
    const made = await tenant();
    const owner = await member(made.id);
    expect((await call('get', '/astrology/tarot-deck', { host: made.host })).status).toBe(200);
    await change(owner.userId, made.id, { 'fields.list': [tax] });
    expect((await call('get', '/astrology/tarot-deck', { host: made.host })).status).toBe(404);
  });

  it('shows own pages at the own address only', async () => {
    const [made, other] = [await tenant(), await tenant()];
    const owner = await member(made.id);
    await change(owner.userId, made.id, { 'pages.own': [{ title: 'Story', slug: 'story', text: 'Once' }], 'pages.menu': [{ name: 'Our story', link: '/pages/story' }] });
    expect((await call('get', '/settings/pages/story', { host: made.host })).text).toContain('Once');
    expect((await call('get', '/settings/pages/story', { host: other.host })).status).toBe(404);
    expect((await call('get', '/settings', { host: made.host })).text).toContain('Our story');
    expect((await call('get', '/settings', { host: other.host })).text).not.toContain('Our story');
  });

  it('keeps pages, fields and pictures behind their permissions', async () => {
    const top = await tenant();
    const made = await tenant(top.path, top.id);
    const { userId } = await member(made.id);
    const permit = (tenantId: string, area: string, data: object) => db.tenantPermission.updateMany({ where: { tenantId, area }, data });
    const fields = (count: number) => ({ 'fields.list': Array.from({ length: count }, (_, i) => ({ id: `F${i}`, name: 'x' })) });
    await permit(top.id, 'fields', { limits: { maxFields: 2 } });
    expect((await change(userId, made.id, fields(3))).text).toContain('At most 2 fields');
    expect((await change(userId, made.id, fields(2))).status).toBe(200);
    await permit(made.id, 'fields', { level: 'VIEW' });
    expect((await change(userId, made.id, fields(1))).status).toBe(403);
    await permit(made.id, 'pages', { level: 'HIDDEN' });
    expect((await change(userId, made.id, { 'pages.menu': [] })).status).toBe(403);

    const upload = () => call('post', `/tenants/${made.id}/pictures`, { user: userId }).attach('file', Buffer.from('89504e470d0a1a0a00', 'hex'), 'a.png');
    expect((await upload()).text).toMatch(/users\/avatars\/[a-f0-9]{32}\.png/);
    await permit(made.id, 'brand', { level: 'VIEW' });
    expect((await upload()).status).toBe(403);
  });

  it('starts a new tenant from a preset', async () => {
    const boss = await person(MAIN_TENANT_ID, 'SUPER_ADMIN');
    const names = JSON.parse((await call('get', '/tenants/presets', { user: boss })).text);
    const create = (preset: string) => call('post', '/tenants', { user: boss }, { name: 'Preset', slug: `p-${randomUUID().slice(0, 8)}`, preset });
    const { id } = JSON.parse((await create(names[0])).text);
    const [saved] = await db.tenantSetting.findMany({ where: { tenantId: id, key: 'fields.list' } });
    expect(saved.value).toHaveLength(1);
    expect((await create('Nothing')).status).toBe(400);
  });
});

describe('currencies and countries', () => {
  const change = (user: string, id: string, settings: object) => call('patch', `/tenants/${id}`, { user }, { settings });
  const currencies = (...codes: string[]) => ({ 'currencies.list': codes.map((code) => ({ code })) });
  const consultant = async (tenantId: string, currency: string, consultationFee: number) => {
    const userId = await person(tenantId, 'CONSULTANT');
    const { id } = await db.consultant.create({ data: { tenantId, userId, domain: 'LEGAL', hourlyRate: 10, consultationFee, currency, verificationStatus: 'VERIFIED' } });
    await db.consultantAvailability.createMany({
      data: Array.from({ length: 7 }, (_, dayOfWeek) => ({ tenantId, consultantId: id, dayOfWeek, startTime: new Date('1970-01-01T00:00:00Z'), endTime: new Date('1970-01-01T23:30:00Z') })),
    });
    return { id, userId };
  };
  const inThreeDays = (hour: number) => {
    const at = new Date(Date.now() + 72 * HOUR);
    at.setUTCHours(hour, 0, 0, 0);
    return at;
  };

  it('offers only prices in currencies that are switched on, and keeps what was booked', async () => {
    const made = await tenant();
    const owner = await member(made.id);
    const [yen, rupee] = [await consultant(made.id, 'JPY', 5000), await consultant(made.id, 'INR', 900)];
    const customer = await person(made.id);
    const list = async (query = '') => (await call('get', `/consultants${query}`, { host: made.host })).text;
    const book = (consultantId: string, hour: number) => call('post', '/appointments', { host: made.host, user: customer }, { consultantId, scheduledAt: inThreeDays(hour) });

    // The standard list has no yen.
    expect(await list()).not.toContain(yen.id);
    expect((await call('get', `/consultants/${yen.id}`, { host: made.host })).status).toBe(404);
    expect((await book(yen.id, 9)).text).toContain('JPY are not offered');
    expect((await change(owner.userId, made.id, currencies('JPY', 'INR'))).status).toBe(200);
    expect(await list()).toContain(yen.id);
    expect(await list('?maxPrice=6000')).not.toContain(rupee.id);
    expect(await list('?maxPrice=6000')).toContain(yen.id);
    expect(await list('?maxPrice=1000&currency=INR')).toContain(rupee.id);
    expect([(await book(yen.id, 9)).status, (await book(rupee.id, 10)).status]).toEqual([201, 201]);

    await change(owner.userId, made.id, currencies('INR'));
    expect(await list()).not.toContain(yen.id);
    expect((await book(yen.id, 11)).text).toContain('JPY are not offered');
    expect((await call('get', '/appointments', { host: made.host, user: customer })).text).toContain('JPY');

    // The consultant chooses another price; the booking keeps the old one.
    const price = (body: object) => call('patch', '/consultants/me', { host: made.host, user: yen.userId }, body);
    expect((await price({ consultationFee: 700 })).text).toContain('JPY are not offered');
    expect((await price({ consultationFee: 700.555, currency: 'INR' })).status).toBe(400);
    expect((await price({ consultationFee: 700, currency: 'INR' })).status).toBe(200);
    expect(await list()).toContain(yen.id);
    const booked = await db.appointment.findFirstOrThrow({ where: { consultantId: yen.id } });
    expect([booked.currency, Number(booked.amountCharged)]).toEqual(['JPY', 5000]);
    expect(await db.consultant.findUniqueOrThrow({ where: { id: yen.id } })).toMatchObject({ currency: 'INR' });
  });

  it('gives an applicant and a customer the currency of the site', async () => {
    const made = await tenant();
    const owner = await member(made.id);
    await change(owner.userId, made.id, { 'currencies.list': [{ code: 'JPY' }, { code: 'INR', countries: ['IN'] }] });
    const customer = await person(made.id);
    const me = async () => (await call('get', '/users/me', { host: made.host, user: customer })).body.data;
    const save = (body: object) => call('patch', '/users/me', { host: made.host, user: customer }, body);
    expect(await me()).toMatchObject({ currency: 'JPY', country: null });
    expect((await save({ country: 'IN' })).status).toBe(200);
    expect(await me()).toMatchObject({ currency: 'INR', country: 'IN' });
    expect((await save({ country: 'XX' })).status).toBe(400);
    expect((await save({ currency: 'EUR' })).status).toBe(400);

    const application = { domain: 'TAX', bio: 'x'.repeat(60), yearsOfExperience: 3 };
    await change(owner.userId, made.id, { 'fields.list': [{ id: 'TAX', name: 'Tax' }] });
    const apply = (body: object) => call('post', '/consultants', { host: made.host, user: customer }, { ...application, ...body });
    expect((await apply({ consultationFee: 10, currency: 'EUR' })).text).toContain('EUR are not offered');
    expect((await apply({ consultationFee: 10.5 })).text).toContain('no decimals');
    expect((await apply({ consultationFee: 5000 })).status).toBe(201);
    expect(await db.consultant.findFirst({ where: { userId: customer } })).toMatchObject({ currency: 'JPY' });
  });

  it('takes bookings only from the countries of the site', async () => {
    const made = await tenant();
    const owner = await member(made.id);
    const free = await consultant(made.id, 'USD', 0);
    const customer = await person(made.id);
    const book = (hour: number) => call('post', '/appointments', { host: made.host, user: customer }, { consultantId: free.id, scheduledAt: inThreeDays(hour) });
    const move = (country: string) => call('patch', '/users/me', { host: made.host, user: customer }, { country });
    expect((await book(9)).status).toBe(201);
    expect((await call('patch', `/tenants/${made.id}`, { user: owner.userId }, { countries: ['IN', 'NP'] })).status).toBe(200);
    expect((await call('get', '/settings', { host: made.host })).body.countries).toEqual(['IN', 'NP']);
    expect((await book(10)).text).toContain('choose your country');
    await move('US');
    expect((await book(10)).text).toContain('not offered in United States');
    await move('NP');
    expect((await book(10)).status).toBe(201);
  });

  it('keeps currencies behind their permission and limit', async () => {
    const top = await tenant();
    const made = await tenant(top.path, top.id);
    const { userId } = await member(made.id);
    const boss = await person(MAIN_TENANT_ID, 'SUPER_ADMIN');
    const permit = (tenantId: string, data: object) => db.tenantPermission.updateMany({ where: { tenantId, area: 'currencies' }, data });
    await permit(top.id, { limits: { allowed: ['INR', 'JPY'] } });
    for (const user of [userId, boss]) expect((await change(user, made.id, currencies('INR', 'USD'))).text).toContain('Not allowed for this tenant: USD');
    expect((await change(userId, made.id, currencies('INR'))).status).toBe(200);
    expect((await call('get', '/settings', { host: made.host })).body.currencies).toEqual([{ code: 'INR' }]);
    await permit(made.id, { level: 'VIEW' });
    expect((await change(userId, made.id, currencies('JPY'))).status).toBe(403);
  });
});

describe('languages', () => {
  const change = (user: string, id: string, changes: object) => call('patch', `/tenants/${id}`, { user }, changes);
  const languages = (...codes: string[]) => ({ settings: { 'languages.list': codes.map((code) => ({ code })) } });
  const offered = async (host: string) => (await call('get', '/settings', { host })).body.languages;
  const texts = (host: string, language: string) => call('get', `/settings/texts/${language}`, { host });
  const permit = (tenantId: string, data: object) => db.tenantPermission.updateMany({ where: { tenantId, area: 'languages' }, data });

  it('has its own words at its own address only, over those of the platform', async () => {
    const [made, other] = [await tenant(), await tenant()];
    const { userId } = await member(made.id);
    const boss = await person(MAIN_TENANT_ID, 'SUPER_ADMIN');
    expect(await offered(made.host)).toEqual(['en']);
    expect((await texts(made.host, 'hi')).status).toBe(404);

    expect((await change(boss, MAIN_TENANT_ID, { texts: { hi: { Send: 'platform', Back: 'platform' } } })).status).toBe(200);
    for (const { id } of [made, other]) expect((await change(boss, id, languages('hi', 'en'))).status).toBe(200);
    expect(await offered(made.host)).toEqual(['hi', 'en']);
    expect((await change(userId, made.id, { texts: { hi: { Send: 'own', 'Page {page}': 'पेज {page}' } } })).status).toBe(200);
    expect((await texts(made.host, 'hi')).body).toEqual({ Send: 'own', Back: 'platform', 'Page {page}': 'पेज {page}' });
    expect((await texts(other.host, 'hi')).body).toEqual({ Send: 'platform', Back: 'platform' });
    expect((await call('get', `/tenants/${made.id}/texts/hi`, { user: userId })).body).toMatchObject({ own: { Send: 'own' }, platform: { Send: 'platform' } });

    // Going back leaves the others alone.
    expect((await change(userId, made.id, { texts: { hi: { Send: null } } })).status).toBe(200);
    expect((await texts(made.host, 'hi')).body).toEqual({ Send: 'platform', Back: 'platform', 'Page {page}': 'पेज {page}' });
    const history = await call('get', `/tenants/${made.id}/history`, { user: userId });
    expect(history.text).toContain('\\"Send\\": \\"own\\"');
    expect((await change(userId, made.id, { texts: { hi: { 'Page {page}': 'पेज' } } })).text).toContain('has to keep {page}');
    await change(boss, MAIN_TENANT_ID, { texts: { hi: { Send: null, Back: null } } });
  });

  it('keeps languages and texts behind their permission and limit', async () => {
    const top = await tenant();
    const made = await tenant(top.path, top.id);
    const { userId } = await member(made.id);
    const stranger = await member((await tenant()).id);
    const boss = await person(MAIN_TENANT_ID, 'SUPER_ADMIN');
    await permit(top.id, { limits: { allowed: ['hi', 'ta'] } });
    for (const user of [userId, boss]) expect((await change(user, made.id, languages('hi', 'en'))).text).toContain('Not allowed for this tenant: en');
    expect((await change(userId, made.id, languages('ta'))).status).toBe(200);
    expect(await offered(made.host)).toEqual(['ta']);
    // A limit that comes later counts at once.
    await permit(top.id, { limits: { allowed: ['hi'] } });
    await change(boss, made.id, { name: `Renamed ${run}` });
    expect(await offered(made.host)).toEqual(['hi']);

    const read = async (user: string) => (await call('get', `/tenants/${made.id}/texts/hi`, { user })).status;
    const write = (user: string) => change(user, made.id, { texts: { hi: { Send: 'x' } } });
    expect([await read(stranger.userId), (await write(stranger.userId)).status]).toEqual([404, 404]);
    await permit(made.id, { level: 'VIEW' });
    expect([await read(userId), (await write(userId)).status]).toEqual([200, 403]);
    await permit(made.id, { level: 'PROPOSE' });
    expect((await write(userId)).body).toEqual({ proposed: true });
    expect(await db.tenantTranslation.count({ where: { tenantId: made.id } })).toBe(0);
    const [proposal] = (await call('get', `/tenants/${made.id}`, { user: boss })).body.proposals;
    expect(proposal.texts).toEqual({ hi: { Send: 'x' } });
    expect((await call('post', `/tenants/${made.id}/proposals/${proposal.id}`, { user: boss }, { approve: true })).status).toBeLessThan(300);
    expect((await texts(made.host, 'hi')).body).toEqual({ Send: 'x' });
    await permit(made.id, { level: 'HIDDEN' });
    expect(await read(userId)).toBe(403);
  });

  it('keeps the language that somebody chose, and none that nobody chose', async () => {
    const made = await tenant();
    const customer = await db.user.create({ data: { tenantId: made.id, email: `${run}-lang@test.invalid`, firstName: 'A', lastName: 'B' } });
    const me = async () => (await call('get', '/users/me', { host: made.host, user: customer.id })).body.data.locale;
    const save = async (locale: string) => (await call('patch', '/users/me', { host: made.host, user: customer.id }, { locale })).status;
    expect(await me()).toBeNull();
    expect([await save('hindi'), await save('hi')]).toEqual([400, 200]);
    expect(await me()).toBe('hi');
  });
});

describe('messages and AI instructions', () => {
  const change = (user: string, id: string, changes: object) => call('patch', `/tenants/${id}`, { user }, changes);
  const permit = (tenantId: string, area: string, data: object) => db.tenantPermission.updateMany({ where: { tenantId, area }, data });
  const dispatch = (tenantId: string, job: object) => app.get(TenantSites).run(tenantId, () => app.get(NotificationsService).dispatch(job as never));
  const key = 'message:payment_received.text';

  it('writes to customers in the words and the language of their site, and leaves old messages alone', async () => {
    const [made, other] = [await tenant(), await tenant()];
    const { userId } = await member(made.id);
    const boss = await person(MAIN_TENANT_ID, 'SUPER_ADMIN');
    for (const { id } of [made, other]) await change(boss, id, { settings: { 'languages.list': [{ code: 'en' }, { code: 'hi' }] } });
    const customers = { [made.id]: await person(made.id), [other.id]: await person(other.id) };
    const tell = async ({ id }: { id: string }) => {
      const job = { userId: customers[id], message: { id: 'payment_received', values: { amount: { amount: '900', currency: 'INR' }, reference: 'APT-1' } }, data: { appointmentId: 'a1' } };
      const { notificationId } = await dispatch(id, job);
      return notificationId && (await db.notification.findUniqueOrThrow({ where: { id: notificationId } }));
    };
    const first = await tell(made);
    expect(first).toMatchObject({ tenantId: made.id, type: 'payment_received', message: 'We received your payment of ₹900.00. Your appointment APT-1 is confirmed.', metadata: { appointmentId: 'a1' } });

    expect((await change(boss, MAIN_TENANT_ID, { texts: { en: { [key]: 'Platform: {amount}' } } })).status).toBe(200);
    expect((await change(userId, made.id, { texts: { en: { [key]: 'Own: {amount}' } } })).status).toBe(200);
    expect(await tell(made)).toMatchObject({ message: 'Own: ₹900.00' });
    expect(await tell(other)).toMatchObject({ message: 'Platform: ₹900.00' });
    await db.user.update({ where: { id: customers[made.id] }, data: { locale: 'hi' } });
    expect(await tell(made)).toMatchObject({ title: 'भुगतान मिल गया' });
    // The website has no use for them.
    expect((await call('get', '/settings/texts/en', { host: made.host })).text).not.toContain('message:');
    expect((await call('get', `/tenants/${made.id}/texts/en`, { user: userId })).text).not.toContain('message:');

    const off = Object.fromEntries(['in_app', 'email', 'sms'].map((channel) => [`messages.payment_received.${channel}`, false]));
    expect((await change(userId, made.id, { settings: off })).status).toBe(200);
    expect(await tell(made)).toBeNull();
    expect(await tell(other)).not.toBeNull();
    expect((await change(userId, made.id, { settings: { 'messages.password_reset.email': false } })).status).toBe(400);
    expect(await db.notification.findUnique({ where: { id: (first as { id: string }).id } })).toMatchObject({ message: expect.stringContaining('APT-1 is confirmed') });
    await change(boss, MAIN_TENANT_ID, { texts: { en: { [key]: null } } });
  });

  it('keeps the words of messages apart from those of the website', async () => {
    const made = await tenant();
    const { userId } = await member(made.id);
    const stranger = await member((await tenant()).id);
    const write = (texts: object) => change(userId, made.id, { texts: { en: texts } });
    const read = async (user: string) => (await call('get', `/tenants/${made.id}/messages/en`, { user })).status;
    const preview = (user: string, texts: object) => call('post', `/tenants/${made.id}/messages/payment_received/preview`, { user }, { language: 'en', texts });
    await permit(made.id, 'languages', { level: 'HIDDEN' });
    expect([(await write({ Send: 'x' })).status, (await write({ Send: 'x', [key]: 'y' })).status, (await write({ [key]: 'y' })).status]).toEqual([403, 403, 200]);
    const shown = await preview(userId, { [key]: '<b>{amount}</b>' });
    expect(shown.status).toBe(200);
    expect(shown.body.text).toBe('<b>₹900</b>');
    expect(shown.body.html).not.toContain('<b>');
    expect((await preview(userId, { [key]: '{nothing}' })).status).toBe(400);
    expect((await preview(userId, { Send: 'x' })).status).toBe(400);
    expect(await db.tenantTranslation.count({ where: { tenantId: made.id } })).toBe(1); // A preview saves nothing.
    expect([await read(stranger.userId), (await preview(stranger.userId, {})).status]).toEqual([404, 404]);

    await permit(made.id, 'languages', { level: 'CHANGE' });
    await permit(made.id, 'messages', { level: 'VIEW' });
    const test = () => call('post', `/tenants/${made.id}/messages/payment_received/test`, { user: userId }, { language: 'en' });
    expect([await read(userId), (await write({ [key]: 'z' })).status, (await write({ Send: 'x' })).status, (await test()).status]).toEqual([200, 403, 200, 403]);
    await permit(made.id, 'messages', { level: 'HIDDEN' });
    expect([await read(userId), (await preview(userId, {})).status]).toEqual([403, 403]);
  });

  it('tells the AI what the tenant and then the platform want, and nobody else', async () => {
    const made = await tenant();
    const { userId } = await member(made.id);
    const settings = { 'ai.instructions': 'Our secret tone', 'ai.fields': [{ field: 'TAX', instructions: 'You know taxes' }] };
    expect((await change(userId, made.id, { settings })).status).toBe(200);
    expect((await change(userId, made.id, { settings: { 'ai.rules': 'None' } })).status).toBe(400);
    const told = (tenantId: string, field: string) => app.get(TenantSites).run(tenantId, async () => app.get(PlatformSettingsService).instructionsFor(field));
    expect(await told(made.id, 'TAX')).toMatchObject({ general: 'Our secret tone', field: 'You know taxes', rules: expect.stringContaining('emergency') });
    expect(await told((await tenant()).id, 'TAX')).toMatchObject({ general: null, field: null });
    expect((await call('get', '/settings', { host: made.host })).text).not.toMatch(/secret tone|know taxes|emergency number now\.\\n/);
    const seen = await call('get', `/tenants/${made.id}/settings`, { user: userId });
    expect(seen.text).toContain('Our secret tone');
    expect(seen.text).not.toContain('ai.rules');
    await permit(made.id, 'ai', { level: 'HIDDEN' });
    expect((await call('get', `/tenants/${made.id}/settings`, { user: userId })).text).not.toContain('Our secret tone');
    expect((await change(userId, made.id, { settings })).status).toBe(403);
  });
});

describe('signing in with a code, and accepting new terms', () => {
  const change = (user: string, id: string, settings: object) => call('patch', `/tenants/${id}`, { user }, { settings });
  const body = (answer: request.Response) => JSON.parse(answer.text).data ?? JSON.parse(answer.text);
  const lastCode = (tenantId: string) => {
    const job = jobs.filter((item) => item.tenantId === tenantId && item.data?.message?.id === 'sign_in_code').at(-1)!;
    return { to: job.data.to, code: job.data.message.values.code as string };
  };
  const setUp = async () => {
    const made = await tenant();
    const { userId } = await member(made.id);
    await db.tenantPermission.updateMany({ where: { tenantId: made.id, area: { startsWith: 'platform-' } }, data: { level: 'HIDDEN' } });
    const keys = { 'email.sendgridApiKey': 'SG.theirs', 'email.fromEmail': 'a@b.co', 'sms.twilioAccountSid': 'AC1', 'sms.twilioAuthToken': 't', 'sms.twilioPhoneNumber': '+14155550100' };
    expect((await call('patch', `/tenants/${made.id}/services`, { user: userId }, { changes: keys })).status).toBe(200);
    const ways = await change(userId, made.id, { 'signin.password': false, 'signin.email_code': true, 'signin.phone': true, 'signin.phone_prefixes': '+91' });
    expect([ways.status, ways.text]).toEqual([200, expect.any(String)]);
    return { ...made, owner: userId };
  };
  const person1 = { firstName: 'New', lastName: 'Person', consentTerms: true, consentPrivacy: true };

  it('creates an account by number, which counts on this site only', async () => {
    const [made, other] = [await setUp(), await setUp()];
    const to = '+919876500001';
    const at = { host: made.host };
    expect((await call('post', '/auth/login', at, { email: 'a@b.co', password: 'x' })).status).toBe(403);
    expect((await call('post', '/auth/code', { host: 'platform.test' }, { to })).status).toBe(403);
    expect((await call('post', '/auth/code', at, { to })).status).toBe(200);
    const sent = lastCode(made.id);
    expect(sent.to).toEqual({ phone: to });
    expect((await call('post', '/auth/code/verify', { host: other.host }, { to, code: sent.code })).status).toBe(400);
    const { signUpToken: token } = body(await call('post', '/auth/code/verify', at, { to, code: sent.code }));
    const details = { ...person1, token, email: `phone-${run}@test.invalid` };
    expect((await call('post', '/auth/code/register', { host: other.host }, details)).status).toBe(400);
    expect((await call('post', '/auth/code/register', at, details)).status).toBe(201);
    expect((await call('post', '/auth/code/register', at, details)).status).toBe(400);

    const user = await db.user.findFirstOrThrow({ where: { tenantId: made.id, signInPhone: to } });
    expect(user).toMatchObject({ email: details.email, emailVerifiedAt: null, passwordHash: null });
    await call('post', '/auth/code', at, { to });
    expect(body(await call('post', '/auth/code/verify', at, { to, code: lastCode(made.id).code })).user.id).toBe(user.id);

    // The same number is free at the neighbour, and taken here.
    const second = await person(made.id);
    const add = async (host: string, id: string, tenantId: string) => {
      await call('post', '/users/me/phone/code', { host, user: id }, { to });
      return (await call('post', '/users/me/phone', { host, user: id }, { to, code: lastCode(tenantId).code })).status;
    };
    expect(await add(made.host, second, made.id)).toBe(409);
    const neighbour = await person(other.id);
    expect(await add(other.host, neighbour, other.id)).toBe(200);
    expect(body(await call('get', '/users/me', { host: other.host, user: neighbour })).signInPhone).toBe(to);
    expect((await call('delete', '/users/me/phone', { host: other.host, user: neighbour })).status).toBe(200);
    expect(await db.user.count({ where: { signInPhone: to } })).toBe(1);
  });

  it('makes one account of two sign-ups at the same moment', async () => {
    const signUp = { ...person1, email: `twice-${run}@test.invalid`, password: 'Long-enough-1!' };
    const answers = await Promise.all([1, 2, 3].map(() => call('post', '/auth/register', {}, signUp)));
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 409, 409]);
    expect(await db.user.count({ where: { email: signUp.email } })).toBe(1);
  });

  it('lets nobody new in where registration is closed, except somebody invited to manage', async () => {
    const made = await setUp();
    expect((await change(made.owner, made.id, { 'signin.registration': false })).status).toBe(200);
    const before = jobs.length;
    const to = `nobody-${run}@test.invalid`;
    expect((await call('post', '/auth/code', { host: made.host }, { to })).status).toBe(200);
    expect(jobs.length).toBe(before);

    const boss = await person(MAIN_TENANT_ID, 'SUPER_ADMIN');
    expect((await call('patch', '/admin/settings', { user: boss }, { changes: { 'signin.registration': false } })).status).toBe(400);
    expect((await change(boss, MAIN_TENANT_ID, { 'signin.password': false })).status).toBe(400);
    expect((await change(boss, MAIN_TENANT_ID, { 'signin.registration': false })).status).toBe(200);
    try {
      const signUp = { ...person1, email: `guest-${run}@test.invalid`, password: 'Long-enough-1!' };
      expect((await call('post', '/auth/register', {}, signUp)).status).toBe(403);
      const invitation = { tenantId: made.id, email: signUp.email, role: 'ADMIN' as const };
      const { id } = await db.tenantInvitation.create({ data: { ...invitation, expiresAt: new Date(Date.now() - HOUR) } });
      expect((await call('post', '/auth/register', {}, signUp)).status).toBe(403);
      await db.tenantInvitation.update({ where: { id }, data: { expiresAt: new Date(Date.now() + HOUR) } });
      // The invitation is accepted at the main platform, so it opens nothing on the closed site itself.
      await call('post', '/auth/code', { host: made.host }, { to: signUp.email });
      expect(jobs.filter((item) => item.tenantId === made.id && item.data?.to?.email === signUp.email)).toEqual([]);
      expect((await call('post', '/auth/register', {}, signUp)).status).toBe(201);
    } finally {
      expect((await change(boss, MAIN_TENANT_ID, { 'signin.registration': null })).status).toBe(200);
    }
  });

  it('asks again for consent, and refuses new things until then', async () => {
    const made = await setUp();
    const at = { host: made.host, user: await person(made.id) };
    const me = async () => body(await call('get', '/users/me', at));
    const book = async () => (await call('post', '/appointments', at, { consultantId: randomUUID() })).text;
    const refused = 'accept the new terms first';
    expect((await me()).pendingConsents).toEqual([]);

    const ask = (user: string, page = 'terms', what = 'ask') => call('post', `/tenants/${made.id}/consents/${page}/${what}`, { user }, {});
    await db.tenantPermission.updateMany({ where: { tenantId: made.id, area: 'legal' }, data: { level: 'PROPOSE' } });
    expect((await ask(made.owner)).status).toBe(403);
    await db.tenantPermission.updateMany({ where: { tenantId: made.id, area: 'legal' }, data: { level: 'CHANGE' } });
    expect((await ask(made.owner, 'refunds')).status).toBe(404);
    expect((await change(made.owner, made.id, { 'legal.terms': '## New' })).status).toBe(200);
    expect(await book()).not.toContain(refused);
    const [terms] = body(await ask(made.owner));
    expect(terms).toMatchObject({ page: 'terms', people: 1, accepted: 0, askedAt: expect.any(String) });

    expect((await me()).pendingConsents).toEqual([{ page: 'terms', version: terms.version }]);
    expect(await book()).toContain(refused);
    expect((await call('get', '/appointments', at)).status).toBe(200);
    expect((await call('post', '/users/me/consents', at, { terms: 'old' })).status).toBe(409);
    expect((await call('post', '/users/me/consents', at, { terms: terms.version })).status).toBe(200);
    expect((await me()).pendingConsents).toEqual([]);
    expect(await book()).not.toContain(refused);
    expect(body(await call('get', `/tenants/${made.id}/consents`, { user: made.owner }))[0].accepted).toBe(1);

    // The next text can be asked for again, and the asking be stopped.
    await change(made.owner, made.id, { 'legal.terms': '## Newer' });
    expect((await me()).pendingConsents).toEqual([]);
    await ask(made.owner);
    expect((await me()).pendingConsents).toHaveLength(1);
    await ask(made.owner, 'terms', 'stop');
    expect((await me()).pendingConsents).toEqual([]);
    expect((await call('get', `/tenants/${made.id}/history`, { user: made.owner })).text).toContain('TENANT_CONSENT_ASKED');
  });
});

describe('what people send about themselves', () => {
  const roleOf = async (id: string) => (await db.user.findUniqueOrThrow({ where: { id }, select: { role: true } })).role;

  it('never reaches past their own preferences', async () => {
    const [user, other] = [await person(MAIN_TENANT_ID), await person(MAIN_TENANT_ID)];
    const attempts: object[] = [
      { user: { update: { role: 'SUPER_ADMIN' } } },
      { theme: 'dark', user: { update: { role: 'SUPER_ADMIN', twoFactorEnabled: true } } },
      { user: { connect: { id: other } } },
      { userId: other },
      { tenantId: randomUUID() },
      { emailNotifications: { user: 'x'.repeat(50) } },
      { theme: { set: 'dark' } },
    ];
    // The second round changes a row that exists.
    for (const round of [1, 2]) {
      for (const body of attempts) {
        const { status } = await call('patch', '/users/me/preferences', { user }, body);
        expect([round, body, status, await roleOf(user)]).toEqual([round, body, 400, 'USER']);
      }
      await call('patch', '/users/me/preferences', { user }, { theme: 'dark', smsNotifications: { new_message: false } }).expect(200);
    }
    expect(await db.userPreferences.findUniqueOrThrow({ where: { userId: user } })).toMatchObject({ theme: 'dark', smsNotifications: { new_message: false } });
    expect(await db.userPreferences.count({ where: { userId: other } })).toBe(0);
  });
});
