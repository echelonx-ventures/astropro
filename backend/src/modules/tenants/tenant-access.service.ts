import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Tenant, TenantMember, TenantMemberPermission, TenantPermission, UserRole } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { idsInPath, statusOf } from '../../database/tenant-sites.service';
import type { AuthenticatedUser } from '../../common/guards/jwt-auth.guard';
import { AREAS, AreaId, EVERYTHING, findArea, isAtLeast, least, Limits, NOTHING, Permission } from './permissions';

export type Actor = Pick<AuthenticatedUser, 'id' | 'role' | 'email'>;
type Db = Prisma.TransactionClient;
type Link = Tenant & { permissions: TenantPermission[] };
type Membership = TenantMember & { permissions: TenantMemberPermission[] };

/** What the last tenant of the chain may do: the least of every step down to it. */
export function permissionOf(chain: Link[], area: AreaId): Permission {
  return chain.reduce<Permission>((above, { permissions }) => {
    const own = permissions.find((permission) => permission.area === area);
    return least(above, own ? { ...own, limits: own.limits as Limits } : NOTHING);
  }, EVERYTHING);
}

/** What one person may do in the tenant they belong to. */
function permissionOfMember(chain: Link[], member: Membership, area: AreaId): Permission {
  let permission = permissionOf(chain, area);
  if (member.role !== 'OWNER') {
    const own = member.permissions.find((item) => item.area === area);
    // Only Owners pass anything on.
    permission = least(permission, own ? { level: own.level, limits: {}, canDelegate: false } : NOTHING);
  }
  const status = statusOf(chain);
  if (status === 'CLOSED') return NOTHING;
  return status === 'PAUSED' ? least(permission, { level: 'VIEW', limits: {}, canDelegate: false }) : permission;
}

/** What one person may do with one tenant. */
export class Access {
  constructor(
    readonly tenant: Tenant,
    readonly chain: Link[],
    readonly isSuperAdmin: boolean,
    /** Their membership in this very tenant. */
    private readonly member: Membership | undefined,
    /** What they have in tenants above it, where they may manage the ones below. */
    private readonly above: Array<(area: AreaId) => Permission>,
  ) {}

  /** They decide about this tenant from above, so they are not bound by what it may do itself. */
  get managesFromAbove() {
    return this.isSuperAdmin || this.above.some((has) => isAtLeast(has('tenants').level, 'CHANGE'));
  }

  /** They see the totals of this tenant, but not the people behind them. */
  get seesTotals() {
    return this.isSuperAdmin || this.above.length > 0 || isAtLeast(this.can('reports').level, 'VIEW');
  }

  get isOwner() {
    return this.member?.role === 'OWNER';
  }

  can(area: AreaId): Permission {
    if (this.isSuperAdmin) return EVERYTHING;
    const own = this.member ? permissionOfMember(this.chain, this.member, area) : NOTHING;
    // From above, the level comes from "Tenants below"; the limits of the branch stay.
    // Customers and their money are not passed up: that takes a membership of its own.
    if (findArea(area)!.isAboutPeople) return own;
    const fromAbove = this.above.map((has) => ({ ...permissionOf(this.chain, area), level: has('tenants').level, canDelegate: false }));
    return [own, ...fromAbove].reduce((best, next) => (isAtLeast(best.level, next.level) ? best : next));
  }

  /** What they may pass on to this tenant. */
  mayGive(area: AreaId): Permission {
    if (this.isSuperAdmin) return EVERYTHING;
    return this.above
      .filter((has) => isAtLeast(has('tenants').level, 'CHANGE'))
      .map((has) => has(area))
      .reduce((best, next) => (best.canDelegate && isAtLeast(best.level, next.level) ? best : next), NOTHING);
  }

  /** What they may pass on to the Admins of this tenant. */
  mayGiveToAdmins(area: AreaId): Permission {
    if (this.managesFromAbove) return { ...permissionOf(this.chain, area), canDelegate: true };
    const staff = this.can('staff');
    return this.isOwner && staff.level === 'CHANGE' && staff.canDelegate ? this.can(area) : NOTHING;
  }

  require(area: AreaId, level: 'VIEW' | 'PROPOSE' | 'CHANGE') {
    if (isAtLeast(this.can(area).level, level)) return;
    throw new ForbiddenException(`You are not allowed to ${level === 'VIEW' ? 'see' : 'change'} "${findArea(area)!.label}" here`);
  }

  requireFromAbove() {
    if (!this.managesFromAbove) throw new ForbiddenException('Only somebody above this tenant can do that');
  }

  describe() {
    return Object.fromEntries(AREAS.map(({ id }) => [id, this.can(id)])) as Record<AreaId, Permission>;
  }
}

export const VISIT = 'TENANT_VISITED';
export const VISIT_HOURS = 8;

/** The only place that decides who can reach which tenant. */
@Injectable()
export class TenantAccessService {
  constructor(private readonly prisma: PrismaService) {}

  async chainOf(path: string, db: Db = this.prisma.platform): Promise<Link[]> {
    const ids = idsInPath(path);
    const tenants = await db.tenant.findMany({ where: { id: { in: ids } }, include: { permissions: true } });
    return ids.map((id) => {
      const tenant = tenants.find((item) => item.id === id);
      if (!tenant) throw new Error(`Tenant ${id} is missing from the tree`);
      return tenant;
    });
  }

  /** The same answer for a tenant that does not exist and for one that is not theirs. */
  async open(actor: Actor, tenantId: string, db: Db = this.prisma.platform): Promise<Access> {
    const notFound = new NotFoundException('Tenant not found');
    const tenant = await db.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) throw notFound;
    const chain = await this.chainOf(tenant.path, db);
    if (actor.role === UserRole.SUPER_ADMIN) return new Access(tenant, chain, true, undefined, []);

    const memberships = await db.tenantMember.findMany({
      where: { userId: actor.id, tenantId: { in: chain.map(({ id }) => id) } },
      include: { permissions: true },
    });
    const member = memberships.find((item) => item.tenantId === tenant.id);
    const above = memberships
      .filter((item) => item !== member)
      .map((item) => {
        const upTo = chain.slice(0, chain.findIndex(({ id }) => id === item.tenantId) + 1);
        return (area: AreaId) => permissionOfMember(upTo, item, area);
      })
      .filter((has) => has('tenants').level !== 'HIDDEN');

    const isClosedToThem = statusOf(chain) === 'CLOSED' && above.length === 0;
    if ((!member && above.length === 0) || isClosedToThem) throw notFound;
    return new Access(tenant, chain, false, member, above);
  }

  /** The Super Admin may look into any tenant, but says why first, and the tenant can see that. */
  async hasOpenVisit(actorId: string, tenantId: string): Promise<boolean> {
    const visit = await this.prisma.platform.auditLog.findFirst({
      where: { userId: actorId, action: VISIT, entityType: 'Tenant', entityId: tenantId, createdAt: { gt: new Date(Date.now() - VISIT_HOURS * 3_600_000) } },
      select: { id: true },
    });
    return visit !== null;
  }

  /** The start of every branch they can see; null means the whole tree. */
  async branches(actor: Actor): Promise<{ paths: string[]; ids: string[] } | null> {
    if (actor.role === UserRole.SUPER_ADMIN) return null;
    const memberships = await this.prisma.platform.tenantMember.findMany({
      where: { userId: actor.id },
      include: { permissions: true, tenant: true },
    });
    const result = { paths: [] as string[], ids: [] as string[] };
    for (const { tenant, ...member } of memberships) {
      const chain = await this.chainOf(tenant.path);
      if (statusOf(chain) === 'CLOSED') continue;
      result.ids.push(tenant.id);
      if (permissionOfMember(chain, member, 'tenants').level !== 'HIDDEN') result.paths.push(tenant.path);
    }
    return result;
  }
}
