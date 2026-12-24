import { BadRequestException, CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@prisma/client';
import { isUUID } from 'class-validator';
import { currentTenantId, MAIN_TENANT_ID, switchTenant } from '../../database/tenant-scope';
import { TenantSites } from '../../database/tenant-sites.service';
import { AreaId } from './permissions';
import { TenantAccessService } from './tenant-access.service';

const AREA = 'tenant-area';

/** Opens a staff route to people who manage a tenant and have this area. Without it, it is for the platform's staff only. */
export const TenantArea = (area: AreaId, level: 'VIEW' | 'CHANGE') => SetMetadata(AREA, { area, level });

/**
 * Lets somebody signed in at the main site work in a tenant they manage: the
 * browser names it in X-Tenant, and here is decided whether that is allowed.
 * From here on, the request belongs to that tenant.
 */
@Injectable()
export class ActingTenantGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly access: TenantAccessService,
    private readonly sites: TenantSites,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const request = context.switchToHttp().getRequest();
    const tenantId = request.headers['x-tenant'];
    const needed = this.reflector.getAllAndOverride<{ area: AreaId; level: 'VIEW' | 'CHANGE' }>(AREA, [context.getHandler(), context.getClass()]);
    if (tenantId === undefined || !needed || !request.user) {
      // Never carry on in another tenant than the one that was asked for.
      if (tenantId !== undefined && request.user && tenantId !== MAIN_TENANT_ID) throw new ForbiddenException('This is not available for a tenant');
      return true;
    }

    if (!isUUID(tenantId)) throw new BadRequestException('X-Tenant is not valid');
    if (currentTenantId() !== MAIN_TENANT_ID) throw new ForbiddenException('Tenants are managed at the main address');
    const { user } = request;
    // The platform's staff has its own rights on the main site.
    if (tenantId === MAIN_TENANT_ID && [UserRole.ADMIN, UserRole.SUPER_ADMIN].includes(user.role)) return true;
    if (!user.twoFactorEnabled) throw new ForbiddenException('Turn on two-factor authentication in your settings to manage a tenant');

    const access = await this.access.open(user, tenantId);
    access.require(needed.area, needed.level);
    if (access.isSuperAdmin && !(await this.access.hasOpenVisit(user.id, tenantId))) {
      throw new ForbiddenException('Say why you need the data of this tenant first');
    }
    switchTenant(await this.sites.scopeOf(tenantId));
    request.mayActInTenant = true;
    // Inside the tenant they stand above customers and consultants, and nobody else.
    if (!access.isSuperAdmin) request.user = { ...user, role: UserRole.ADMIN };
    return true;
  }
}
