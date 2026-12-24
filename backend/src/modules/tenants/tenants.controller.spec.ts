import type { ExecutionContext } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { MainSiteGuard, TenantInvitationsController, TenantsController, TwoFactorGuard } from './tenants.controller';

describe('managing tenants', () => {
  const as = (user?: object) => ({ switchToHttp: () => ({ getRequest: () => ({ user }) }) }) as unknown as ExecutionContext;

  it('needs two-factor authentication, except to answer an invitation', () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, TenantsController)).toEqual([MainSiteGuard, TwoFactorGuard]);
    expect(Reflect.getMetadata(GUARDS_METADATA, TenantInvitationsController)).toEqual([MainSiteGuard]);
  });

  it('refuses without it, also a Super Admin', () => {
    const guard = new TwoFactorGuard();
    expect(guard.canActivate(as({ twoFactorEnabled: true }))).toBe(true);
    expect(() => guard.canActivate(as({ role: 'SUPER_ADMIN', twoFactorEnabled: false }))).toThrow('two-factor');
    expect(() => guard.canActivate(as())).toThrow('two-factor');
  });
});
