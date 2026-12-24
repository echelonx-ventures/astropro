import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { AuthenticatedUser } from './jwt-auth.guard';

const ROLE_HIERARCHY: Record<string, number> = {
  SUPER_ADMIN: 4,
  ADMIN: 3,
  CONSULTANT: 2,
  USER: 1,
};

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredRoles) {
      return true;
    }

    const { user, mayActInTenant }: { user: AuthenticatedUser; mayActInTenant?: boolean } = context.switchToHttp().getRequest();
    // ActingTenantGuard has checked this very route.
    if (mayActInTenant) return true;

    const userLevel = ROLE_HIERARCHY[user.role] || 0;
    const hasRequiredRole = requiredRoles.some(role => {
      const requiredLevel = ROLE_HIERARCHY[role] || 0;
      return userLevel >= requiredLevel;
    });

    if (!hasRequiredRole) {
      throw new ForbiddenException('Insufficient role to access this resource');
    }

    // Staff can read and change other people's data, so a stolen password must
    // not be enough. Setting two-factor up needs no role, so nobody is locked out.
    const isStaffOnly = requiredRoles.every((role) => (ROLE_HIERARCHY[role] || 0) >= ROLE_HIERARCHY.ADMIN);
    if (isStaffOnly && !user.twoFactorEnabled) {
      throw new ForbiddenException('Turn on two-factor authentication in your settings to use the admin area');
    }

    return true;
  }
}
