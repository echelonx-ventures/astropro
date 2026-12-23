import { RolesGuard } from './roles.guard';

describe('RolesGuard', () => {
  const check = (roles: string[] | undefined, role: string, twoFactorEnabled = false) =>
    new RolesGuard({ getAllAndOverride: () => roles } as any).canActivate({
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({ getRequest: () => ({ user: { role, twoFactorEnabled } }) }),
    } as any);

  it('lets admins into staff routes only with two-factor on', () => {
    for (const roles of [['ADMIN'], ['SUPER_ADMIN'], ['SUPER_ADMIN', 'ADMIN']]) {
      expect(() => check(roles, 'SUPER_ADMIN')).toThrow('two-factor');
      expect(check(roles, 'SUPER_ADMIN', true)).toBe(true);
    }
  });

  it('still refuses a role that is too low', () => {
    expect(() => check(['ADMIN'], 'CONSULTANT', true)).toThrow('Insufficient role');
    expect(() => check(['SUPER_ADMIN'], 'ADMIN', true)).toThrow('Insufficient role');
  });

  it('asks nobody else for two-factor, nor admins elsewhere', () => {
    expect(check(['CONSULTANT', 'SUPER_ADMIN'], 'CONSULTANT')).toBe(true);
    expect(check(undefined, 'SUPER_ADMIN')).toBe(true);
  });
});
