import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { currentTenantId } from './tenant-scope';

// BigInt columns (audit log ids, file sizes) are far below 2^53, but
// JSON.stringify refuses BigInt altogether and the response became a 500.
(BigInt.prototype as unknown as { toJSON: () => number }).toJSON = function (this: bigint) {
  return Number(this);
};

const modelKey = (name: string) => name.charAt(0).toLowerCase() + name.slice(1);
const MODELS = new Set(Prisma.dmmf.datamodel.models.map(({ name }) => modelKey(name)));
/** Tables that describe tenants have a tenantId as well, but belong to the platform. */
const TENANT_MODELS = new Set(
  Prisma.dmmf.datamodel.models
    .filter(({ name, fields }) => !name.startsWith('Tenant') && fields.some((field) => field.name === 'tenantId'))
    .map(({ name }) => modelKey(name)),
);
const RAW = new Set(['$queryRaw', '$executeRaw', '$queryRawUnsafe', '$executeRawUnsafe']);
const FILTERED = new Set([
  'findUnique', 'findUniqueOrThrow', 'findFirst', 'findFirstOrThrow', 'findMany', 'count', 'aggregate', 'groupBy',
  'update', 'updateMany', 'updateManyAndReturn', 'delete', 'deleteMany',
]); // Not upsert: with an extra filter it is no longer one step. The database still guards it.

/**
 * DATABASE_URL with DATABASE_POOL_SIZE. Without one, Prisma opens two connections for each
 * processor, which is too few here: every query is a transaction of its own (see inTenant).
 */
export function databaseUrl(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const { DATABASE_URL: address, DATABASE_POOL_SIZE: size } = env;
  if (!address || !size || !URL.canParse(address)) return address;
  if (!/^[1-9]\d*$/.test(size)) throw new Error(`DATABASE_POOL_SIZE is "${size}", but has to be a number`);
  const url = new URL(address);
  if (!url.searchParams.has('connection_limit')) url.searchParams.set('connection_limit', size);
  return url.toString();
}

type Call = (...args: any[]) => any;

/** From here to the end of the transaction, PostgreSQL shows and accepts rows of this tenant only. */
const enterTenant = (db: Prisma.TransactionClient, tenantId: string) =>
  db.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true), set_config('role', 'platform_tenant', true)`;

function withTenant(model: string, method: string, args: any[], tenantId: string): any[] {
  if (!TENANT_MODELS.has(model) || !FILTERED.has(method)) return args;
  const [options, ...rest] = args;
  return [{ ...options, where: { ...options?.where, tenantId } }, ...rest];
}

/** A model whose every call first goes through `run`. */
const wrapModel = (model: any, run: (method: string, args: any[]) => any) =>
  new Proxy(model, {
    get: (target, method: string) => (typeof target[method] === 'function' ? (...args: any[]) => run(method, args) : target[method]),
  });

function wrapTransaction(tx: Prisma.TransactionClient, tenantId: string): Prisma.TransactionClient {
  return new Proxy(tx, {
    get(target: any, key: string) {
      if (!MODELS.has(key)) return target[key];
      return wrapModel(target[key], (method, args) => target[key][method](...withTenant(key, method, args, tenantId)));
    },
  });
}

/**
 * The database, limited to the tenant of the current scope.
 *
 * Two barriers that do not depend on each other: every query gets the tenant
 * as a filter here, and runs in a transaction with a role for which PostgreSQL
 * hides all other rows (see the migration tenant_data).
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  /**
   * Without any tenant, for the platform itself: tenants, settings, events from
   * outside, and finding out whose turn it is. Never answer a visitor with it.
   */
  declare readonly platform: PrismaClient;

  constructor() {
    const datasourceUrl = databaseUrl();
    super(datasourceUrl ? { datasourceUrl } : undefined);
    const platform = this as PrismaClient;

    return new Proxy(this, {
      get(target: any, key: string) {
        if (key === 'platform') return platform;
        if (key === '$transaction') {
          return async (work: Call, options?: object) => {
            if (typeof work !== 'function') throw new Error('Use $transaction(async (tx) => …): a list would run outside of the tenant');
            const tenantId = currentTenantId();
            return platform.$transaction(async (tx) => {
              await enterTenant(tx, tenantId);
              return work(wrapTransaction(tx, tenantId));
            }, options);
          };
        }
        const inTenant = async (query: () => any) => {
          const [, result] = await platform.$transaction([enterTenant(platform, currentTenantId()), query()]);
          return result;
        };
        if (RAW.has(key)) return (...args: any[]) => inTenant(() => target[key](...args));
        if (MODELS.has(key)) {
          return wrapModel(target[key], (method, args) =>
            inTenant(() => target[key][method](...withTenant(key, method, args, currentTenantId()))),
          );
        }
        const value = target[key];
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  }

  async onModuleInit() {
    await this.$connect();
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}

/** Runs one step of a tenant's transaction with the rights of the platform. */
export async function asPlatform<T>(tx: Prisma.TransactionClient, work: () => Promise<T>): Promise<T> {
  await tx.$executeRaw`SELECT set_config('role', 'none', true)`;
  const result = await work();
  await tx.$executeRaw`SELECT set_config('role', 'platform_tenant', true)`;
  return result;
}
