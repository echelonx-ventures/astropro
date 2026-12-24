/** Runs against a real, migrated and disposable database: DATABASE_URL. */
import { randomUUID } from 'crypto';
import { ConfigService } from '@nestjs/config';
import { PermissionLevel, TenantRole, UserRole } from '@prisma/client';
import { PrismaService } from '../src/database/prisma.service';
import { TenantSites } from '../src/database/tenant-sites.service';
import { MAIN_TENANT_ID, runInTenant } from '../src/database/tenant-scope';
import { NotificationsService } from '../src/modules/notifications/notifications.service';
import { leaveTenants } from '../src/modules/tenants/leave-tenants';
import { AREAS } from '../src/modules/tenants/permissions';
import { Actor, TenantAccessService } from '../src/modules/tenants/tenant-access.service';
import { TenantsService } from '../src/modules/tenants/tenants.service';

const run = randomUUID().slice(0, 8);
const tenantDb = new PrismaService();
const prisma = tenantDb.platform;
const access = new TenantAccessService(tenantDb);
let dns: string[] = [];
class TestService extends TenantsService {
  protected async readTxt() {
    return dns;
  }
}
const notifications = { queueNotification: jest.fn().mockResolvedValue(undefined) };
const service = new TestService(tenantDb, access, { get: () => undefined } as unknown as ConfigService, notifications as unknown as NotificationsService, { changed: async () => undefined, check: () => [], saveTenant: async () => undefined, checkSignIn: () => undefined } as never, new TenantSites(tenantDb, { get: () => undefined } as unknown as ConfigService), {} as never, {} as never, {} as never);

const leave = (userId: string, email: string) =>
  runInTenant({ tenantId: MAIN_TENANT_ID }, () => tenantDb.$transaction((db) => leaveTenants(db, userId, email)));

let count = 0;
async function person(role: UserRole = 'USER'): Promise<Actor> {
  const email = `t${run}-${++count}@test.invalid`;
  const user = await prisma.user.create({ data: { tenantId: MAIN_TENANT_ID, email, firstName: `P${count}`, lastName: 'Test', role, emailVerifiedAt: new Date() } });
  return { id: user.id, role, email };
}
const slug = () => `s-${run}-${++count}`;
let boss: Actor;
const create = async (actor: Actor, parentId?: string) => (await service.create(actor, { parentId, name: 'Test', slug: slug() })).id;
const join = async (tenantId: string, role: TenantRole = 'OWNER') => {
  const actor = await person();
  await service.invite(boss, tenantId, { email: actor.email, role });
  const [invitation] = (await service.myInvitations(actor)).items;
  await service.answerInvitation(actor, invitation.id, true);
  return actor;
};
const allow = (tenantId: string, area: string, more: object = {}, actor = boss) =>
  service.setPermission(actor, tenantId, area, { level: 'CHANGE' as PermissionLevel, canDelegate: true, ...more });
const memberId = async (tenantId: string, { id }: Actor) => (await prisma.tenantMember.findFirstOrThrow({ where: { tenantId, userId: id } })).id;

/** Super Admin > country > city > brand > stall, each made by the owner above it. */
async function fourLevels() {
  const ids: string[] = [await create(boss)];
  const owners: Actor[] = [await join(ids[0])];
  for (const { id, levels } of AREAS) await allow(ids[0], id, { level: levels[levels.length - 1] });
  for (let level = 1; level < 4; level++) {
    ids.push(await create(owners[level - 1], ids[level - 1]));
    owners.push(await join(ids[level]));
    for (const { id, levels } of AREAS) await allow(ids[level], id, { level: levels[levels.length - 1] }, owners[level - 1]);
  }
  return { ids, owners };
}

beforeAll(async () => {
  await prisma.$connect();
  boss = await person('SUPER_ADMIN');
});
afterAll(async () => {
  const users = await prisma.user.findMany({ where: { email: { contains: `t${run}-` } }, select: { id: true } });
  const userId = { in: users.map(({ id }) => id) };
  const tenants = await prisma.tenant.findMany({ where: { slug: { startsWith: `s-${run}` } }, orderBy: { path: 'desc' } });
  await prisma.auditLog.deleteMany({ where: { userId } });
  // Children first.
  for (const { id } of tenants.sort((a, b) => b.path.length - a.path.length)) await prisma.tenant.delete({ where: { id } });
  await prisma.user.deleteMany({ where: { id: userId } });
  await prisma.$disconnect();
});

describe('tenants', () => {
  it('lets every owner see their own branch only', async () => {
    const { ids, owners } = await fourLevels();
    const neighbour = await fourLevels();
    for (const [level, owner] of owners.entries()) {
      const { items } = await service.list(owner);
      expect(items.map(({ id }) => id).sort()).toEqual(ids.slice(level).sort());
      expect(items.find(({ id }) => id === ids[level])!.parentId).toBeNull();
      for (const id of [...ids.slice(0, level), ...neighbour.ids]) await expect(service.get(owner, id)).rejects.toThrow('not found');
    }
    expect((await service.list(await person())).items).toEqual([]);
  });

  it('refuses every action to outsiders, and says no more than "not found"', async () => {
    const { ids, owners } = await fourLevels();
    const id = ids[1];
    const outsiders = [await person(), await person('ADMIN'), owners[2], (await fourLevels()).owners[0]];
    const other = randomUUID();
    for (const actor of outsiders) {
      const attempts = [
        () => service.get(actor, id),
        () => service.history(actor, id, 1),
        () => service.create(actor, { parentId: id, name: 'No', slug: slug() }),
        () => service.update(actor, id, { name: 'Taken over' }),
        () => service.setStatus(actor, id, 'CLOSED'),
        () => service.setPermission(actor, id, 'company', { level: 'CHANGE' }),
        () => service.setMemberPermission(actor, id, other, 'company', 'CHANGE'),
        () => service.invite(actor, id, { email: actor.email, role: 'OWNER' }),
        () => service.withdrawInvitation(actor, id, other),
        () => service.removeMember(actor, id, other),
        () => service.decide(actor, id, other, true),
        () => service.setSlug(actor, id, slug()),
        () => service.listConsents(actor, id),
        () => service.askForConsent(actor, id, 'terms', false),
        () => service.addDomain(actor, id, 'example.com'),
        () => service.verifyDomain(actor, id, other),
        () => service.removeDomain(actor, id, other),
      ];
      for (const attempt of attempts) await expect(attempt()).rejects.toThrow('Tenant not found');
      await expect(service.move(actor, id, null)).rejects.toThrow('Only the Super Admin');
      await expect(create(actor)).rejects.toThrow('Only the Super Admin');
    }
  });

  it('starts closed, and gives an owner nothing by itself', async () => {
    const id = await create(boss);
    const owner = await join(id);
    const seen = await service.get(owner, id);
    expect(seen).toMatchObject({ company: null, countries: null, addresses: null, people: null, permissions: null });
    await expect(service.update(owner, id, { name: 'Mine' })).rejects.toThrow('not allowed');
    await expect(service.setPermission(owner, id, 'company', { level: 'CHANGE' })).rejects.toThrow('above this tenant');
    await expect(service.setStatus(owner, id, 'LIVE')).rejects.toThrow('above this tenant');
  });

  it('takes a permission from the whole branch on the next request', async () => {
    const { ids, owners } = await fourLevels();
    await service.update(owners[3], ids[3], { name: 'Before' });
    await allow(ids[0], 'company', { level: 'VIEW' });
    for (const [level, owner] of owners.entries()) {
      await expect(service.update(owner, ids[level], { name: 'After' })).rejects.toThrow('not allowed');
      expect((await service.get(owner, ids[level])).can.company.level).toBe('VIEW');
    }
    await allow(ids[0], 'company');
    await service.update(owners[3], ids[3], { name: 'After' });
  });

  it('never lets anybody pass on more than they have, or past a lock', async () => {
    const id = await create(boss);
    const owner = await join(id);
    await allow(id, 'tenants');
    const child = await create(owner, id);
    await expect(allow(child, 'company', {}, owner)).rejects.toThrow('may not pass on');
    await allow(id, 'company', { level: 'PROPOSE' });
    await expect(allow(child, 'company', {}, owner)).rejects.toThrow('more than you have');
    await allow(child, 'company', { level: 'PROPOSE' }, owner);
    await allow(id, 'countries', { limits: { allowed: ['IN', 'NP'] } });
    await expect(allow(child, 'countries', { limits: { allowed: ['US'] } }, owner)).rejects.toThrow('beyond your own limit');
    await allow(child, 'company', { level: 'VIEW', isLocked: true });
    await expect(allow(child, 'company', { level: 'PROPOSE' }, owner)).rejects.toThrow('locked');
    await expect(allow(child, 'staff', { isLocked: true }, owner)).rejects.toThrow('Only the Super Admin can lock');
  });

  it('keeps countries inside the limit for the Super Admin too', async () => {
    const id = await create(boss);
    await allow(id, 'countries', { limits: { allowed: ['IN'] } });
    await expect(service.update(boss, id, { countries: ['US'] })).rejects.toThrow('Not allowed for this tenant: US');
  });

  it('keeps countries inside the jurisdiction, at every level', async () => {
    const { ids, owners } = await fourLevels();
    await allow(ids[0], 'countries', { limits: { allowed: ['IN', 'NP'] } });
    await service.update(owners[3], ids[3], { countries: ['NP', 'IN', 'IN'] });
    expect((await service.get(owners[3], ids[3])).countries).toEqual(['IN', 'NP']);
    await expect(service.update(owners[3], ids[3], { countries: ['US'] })).rejects.toThrow('Not allowed for this tenant: US');
    await expect(service.update(owners[0], ids[3], { countries: ['US'] })).rejects.toThrow('Not allowed for this tenant: US');
    await expect(service.update(boss, ids[3], { countries: ['XX1'] })).rejects.toThrow('Not a country');
  });

  it('counts the limits of every tenant above, also with many requests at once', async () => {
    const { ids, owners } = await fourLevels();
    await allow(ids[0], 'tenants', { limits: { maxTenants: 5, maxLevels: 3 } });
    await expect(create(owners[3], ids[3])).rejects.toThrow('No more levels');
    const results = await Promise.allSettled([1, 2, 3, 4, 5, 6].map(() => create(owners[1], ids[1])));
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(2); // 3 were there already.
    expect(await prisma.tenant.count({ where: { path: { contains: ids[0] }, id: { not: ids[0] } } })).toBe(5);
  });

  it('leaves a proposal, which somebody above decides', async () => {
    const { ids, owners } = await fourLevels();
    await allow(ids[1], 'company', { level: 'PROPOSE' });
    expect(await service.update(owners[1], ids[1], { name: 'New name', company: { legalName: 'New Ltd' } })).toEqual({ proposed: true });
    const seen = await service.get(owners[1], ids[1]);
    expect(seen.name).toBe('Test');
    const [proposal] = seen.proposals;
    await expect(service.decide(owners[1], ids[1], proposal.id, true)).rejects.toThrow('above this tenant');
    await service.decide(owners[0], ids[1], proposal.id, true);
    expect(await service.get(owners[1], ids[1])).toMatchObject({ name: 'New name', company: { legalName: 'New Ltd' }, proposals: [] });
    await expect(service.decide(owners[0], ids[1], proposal.id, true)).rejects.toThrow('no longer waiting');
  });

  it('pauses and closes a whole branch', async () => {
    const { ids, owners } = await fourLevels();
    await service.setStatus(boss, ids[1], 'PAUSED');
    await service.update(owners[0], ids[0], { name: 'Above goes on' });
    await expect(service.update(owners[3], ids[3], { name: 'No' })).rejects.toThrow('not allowed');
    expect((await service.get(owners[3], ids[3])).effectiveStatus).toBe('PAUSED');
    await service.setStatus(owners[0], ids[1], 'CLOSED');
    await expect(service.get(owners[3], ids[3])).rejects.toThrow('not found');
    expect((await service.list(owners[2])).items).toEqual([]);
    // The owner of the closed tenant cannot get in further down either; the one above it still can.
    await expect(service.get(owners[1], ids[2])).rejects.toThrow('not found');
    await expect(service.get(owners[0], ids[2])).resolves.toMatchObject({ effectiveStatus: 'CLOSED' });
    await expect(service.setStatus(owners[0], ids[1], 'PAUSED')).rejects.toThrow('Only the Super Admin can open');
    await service.setStatus(boss, ids[1], 'PAUSED');
  });

  it('goes live only when it is complete', async () => {
    const id = await create(boss);
    await expect(service.setStatus(boss, id, 'LIVE')).rejects.toThrow('an Owner, the legal name, the address of the company, a contact email, whose law applies, a country');
    const owner = await join(id);
    await service.update(boss, id, { company: { legalName: 'Ltd', address: 'Street 1', law: 'India', contactEmail: 'a@b.co' }, countries: ['IN'] });
    await service.setStatus(boss, id, 'LIVE');
    await expect(service.removeMember(boss, id, await memberId(id, owner))).rejects.toThrow('needs an Owner');
    await expect(leave(owner.id, owner.email)).rejects.toThrow('needs another Owner');
    await join(id);
    await leave(owner.id, owner.email);
    await expect(service.get(owner, id)).rejects.toThrow('not found');
  });

  it('moves a branch with everything below, but never below itself', async () => {
    const a = await fourLevels();
    const b = await fourLevels();
    await expect(service.move(boss, a.ids[1], a.ids[3])).rejects.toThrow('below itself');
    await expect(service.move(boss, a.ids[1], a.ids[1])).rejects.toThrow('below itself');
    await service.move(boss, a.ids[1], b.ids[0]);
    const moved = await prisma.tenant.findUniqueOrThrow({ where: { id: a.ids[3] } });
    expect(moved.path).toBe(`/${b.ids[0]}/${a.ids[1]}/${a.ids[2]}/${a.ids[3]}/`);
    await expect(service.get(a.owners[0], a.ids[3])).rejects.toThrow('not found');
    await expect(service.get(b.owners[0], a.ids[3])).resolves.toBeDefined();
    await service.move(boss, a.ids[1], null);
    expect((await prisma.tenant.findUniqueOrThrow({ where: { id: a.ids[2] } })).path).toBe(`/${a.ids[1]}/${a.ids[2]}/`);
  });

  it('gives an Admin only what an Owner passed on', async () => {
    const { ids, owners } = await fourLevels();
    const id = ids[2];
    const admin = await join(id, 'ADMIN');
    const adminId = await memberId(id, admin);
    await expect(service.update(admin, id, { name: 'No' })).rejects.toThrow('not allowed');
    await service.setMemberPermission(owners[2], id, adminId, 'company', 'CHANGE');
    await service.update(admin, id, { name: 'Yes' });
    await expect(service.setMemberPermission(admin, id, adminId, 'staff', 'CHANGE')).rejects.toThrow('your own permissions');
    await service.setMemberPermission(owners[2], id, adminId, 'staff', 'CHANGE');
    await expect(service.invite(admin, id, { email: 'x@test.invalid', role: 'OWNER' })).rejects.toThrow('above this tenant');
    const second = await join(id, 'ADMIN');
    await expect(service.setMemberPermission(admin, id, await memberId(id, second), 'company', 'VIEW')).rejects.toThrow('may not pass on');
    await allow(id, 'company', { level: 'VIEW' });
    await expect(service.update(admin, id, { name: 'No more' })).rejects.toThrow('not allowed');
    await service.removeMember(owners[2], id, adminId);
    await expect(service.get(admin, id)).rejects.toThrow('not found');
  });

  it('accepts an invitation only from its confirmed address, once and in time', async () => {
    const id = await create(boss);
    const guest = await person();
    await service.invite(boss, id, { email: guest.email, role: 'OWNER' });
    const [invitation] = (await service.myInvitations(guest)).items;
    await expect(service.answerInvitation(await person(), invitation.id, true)).rejects.toThrow('no longer valid');
    await prisma.user.update({ where: { id: guest.id }, data: { emailVerifiedAt: null } });
    await expect(service.answerInvitation(guest, invitation.id, true)).rejects.toThrow('Confirm your email');
    await prisma.user.update({ where: { id: guest.id }, data: { emailVerifiedAt: new Date() } });
    await prisma.tenantInvitation.update({ where: { id: invitation.id }, data: { expiresAt: new Date(0) } });
    await expect(service.answerInvitation(guest, invitation.id, true)).rejects.toThrow('no longer valid');
    // Known and unknown addresses look the same to whoever invites.
    expect(await service.invite(boss, id, { email: `nobody-${run}@test.invalid`, role: 'ADMIN' })).toEqual({ emailed: false });
  });

  it('gives a domain only to the tenant that proves it, and an address only once', async () => {
    const { ids, owners } = await fourLevels();
    const host = `${run}.example.com`;
    await service.addDomain(owners[0], ids[0], host);
    await service.addDomain(owners[1], ids[1], host); // Claiming it blocks nobody.
    const domain = async (level: number) => (await service.get(owners[level], ids[level])).addresses!.domains[0];
    const first = await domain(0);
    const second = await domain(1);
    dns = ['something else'];
    await expect(service.verifyDomain(owners[1], ids[1], second.id)).rejects.toThrow('not found yet');
    dns = [second.record.value];
    await service.verifyDomain(owners[1], ids[1], second.id);
    dns = [first.record.value];
    await expect(service.verifyDomain(owners[0], ids[0], first.id)).rejects.toThrow('belongs to another tenant');
    await allow(ids[2], 'addresses', { limits: { maxDomains: 0 } });
    await expect(service.addDomain(owners[2], ids[2], host)).rejects.toThrow('No more domains');

    const taken = (await service.get(owners[0], ids[0])).addresses!.slug;
    await expect(service.setSlug(owners[1], ids[1], taken)).rejects.toThrow('already taken');
    await expect(service.setSlug(owners[1], ids[1], 'admin')).rejects.toThrow('reserved');
  });

  it('writes a history that does not name those above', async () => {
    const { ids, owners } = await fourLevels();
    await service.update(owners[1], ids[1], { name: 'Renamed' });
    const own = await service.history(owners[1], ids[1], 1);
    expect(own.items[0]).toMatchObject({ action: 'TENANT_CHANGED', oldValues: { name: 'Test' }, newValues: { name: 'Renamed' } });
    expect(own.items[0].by).not.toBeNull();
    const created = own.items.find(({ action }) => action === 'TENANT_CREATED')!;
    expect(created.by).toBeNull();
    expect(created.newValues).toEqual({ name: 'Test', slug: expect.any(String) });
    expect(JSON.stringify(own)).not.toContain(ids[0]);
    expect(own.items.some(({ newValues }) => newValues?.role === 'OWNER')).toBe(true);
    expect(JSON.stringify(own)).not.toContain(owners[1].email);
    const fromAbove = await service.history(boss, ids[1], 1);
    expect(fromAbove.items.find(({ action }) => action === 'TENANT_CREATED')).toMatchObject({ by: expect.any(String), newValues: { below: 'Test' } });
  });
});
