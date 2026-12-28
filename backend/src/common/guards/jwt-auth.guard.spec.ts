import { JwtAuthGuard } from './jwt-auth.guard';

const user = { id: 'u', email: 'a@b.test', role: 'USER', status: 'ACTIVE', twoFactorEnabled: false };

function enter({ verify = async () => ({ sub: 'u', jti: 'j' }), get = async () => null, find = async () => user as object | null } = {}, token: string | null = 't') {
  const request: any = { headers: token ? { authorization: `Bearer ${token}` } : {} };
  const guard = new JwtAuthGuard(
    { getAllAndOverride: () => false } as any,
    { verifyAsync: verify } as any,
    { user: { findUnique: find } } as any,
    { get } as any,
  );
  return guard.canActivate({ getHandler: () => null, getClass: () => null, switchToHttp: () => ({ getRequest: () => request }) } as any).then(() => request.user);
}
const fails = (message: string) => async () => {
  throw new Error(message);
};

describe('JwtAuthGuard', () => {
  it('lets a valid session in', async () => {
    await expect(enter()).resolves.toEqual(user);
  });

  it.each([
    ['no token', () => enter({}, null)],
    ['a wrong or expired token', () => enter({ verify: fails('jwt expired') as any })],
    ['a token that was signed out', () => enter({ get: (async () => '1') as any })],
    ['somebody who is gone', () => enter({ find: async () => null })],
    ['a suspended account', () => enter({ find: async () => ({ ...user, status: 'SUSPENDED' }) })],
  ])('answers 401 to %s', async (_, attempt) => {
    await expect(attempt()).rejects.toMatchObject({ status: 401 });
  });

  it.each([
    ['Redis', { get: fails('Connection is closed') as any }],
    ['the database', { find: fails("Can't reach database server") as any }],
  ])('answers 503 while %s is away, so that nobody is signed out', async (_, outage) => {
    await expect(enter(outage)).rejects.toMatchObject({ status: 503 });
  });
});
