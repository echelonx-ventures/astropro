import { JwtService } from '@nestjs/jwt';
import { isSameHost, WebsocketsGateway } from './websockets.gateway';

describe('WebsocketsGateway', () => {
  const jwt = new JwtService({ secret: 'test' });
  const redis = { get: jest.fn(), subscribe: jest.fn() };
  const prisma = { user: { findUnique: jest.fn() } };
  const emit = jest.fn();
  const namespace = { use: jest.fn(), to: jest.fn(() => ({ emit })) };
  let gateway: WebsocketsGateway;

  const connect = async (cookie: string) => {
    const socket = { handshake: { headers: { cookie } }, join: jest.fn(), on: jest.fn(), disconnect: jest.fn() };
    const error = await new Promise((next) => namespace.use.mock.calls[0][0](socket, next));
    return { socket, error };
  };
  const token = (expiresIn = 60) => jwt.sign({ sub: 'user-1', jti: 'jti-1' }, { expiresIn });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    redis.get.mockResolvedValue(null);
    redis.subscribe.mockResolvedValue(undefined);
    prisma.user.findUnique.mockResolvedValue({ status: 'ACTIVE' });
    gateway = new WebsocketsGateway(jwt, prisma as never, redis as never, { find: async () => ({ tenantId: 't1' }) } as never);
    (gateway as unknown as { server: unknown }).server = namespace;
    gateway.afterInit(namespace as never);
  });
  afterEach(() => jest.useRealTimers());

  it('lets a signed-in user in, until the session token is over', async () => {
    const { socket, error } = await connect(`theme=dark; access_token=${token()}`);
    expect(error).toBeUndefined();
    expect(socket.join).toHaveBeenCalledWith('user:user-1');

    jest.advanceTimersByTime(58_000);
    expect(socket.disconnect).not.toHaveBeenCalled();
    jest.advanceTimersByTime(3_000);
    expect(socket.disconnect).toHaveBeenCalledWith(true);
  });

  it.each([
    ['no session', () => ''],
    ['a session that is over', () => `access_token=${token(-10)}`],
    ['a token signed by someone else', () => `access_token=${new JwtService({ secret: 'other' }).sign({ sub: 'user-1' })}`],
    ['a session that was signed out', () => (redis.get.mockResolvedValue('1'), `access_token=${token()}`)],
    [
      'a suspended account',
      () => (prisma.user.findUnique.mockResolvedValue({ status: 'SUSPENDED' }), `access_token=${token()}`),
    ],
  ])('refuses %s', async (_name, cookie) => {
    const { socket, error } = await connect(cookie());
    expect(error).toEqual(new Error('Unauthorized'));
    expect(socket.join).not.toHaveBeenCalled();
  });

  it('passes a notification on to its user only', () => {
    gateway.onApplicationBootstrap();
    const [, receive] = redis.subscribe.mock.calls[0];
    receive(JSON.stringify({ userId: 'user-1', notification: { id: 'n1' } }));
    expect(namespace.to).toHaveBeenCalledTimes(1);
    expect(namespace.to).toHaveBeenCalledWith('user:user-1');
    expect(emit).toHaveBeenCalledWith('notification', { id: 'n1' });
  });
});

describe('isSameHost', () => {
  it.each([
    ['https://a.test', 'a.test', true],
    ['https://a.test:8443', 'a.test:8443', true],
    ['https://b.test', 'a.test', false],
    ['https://a.test.evil.test', 'a.test', false],
    ['null', 'a.test', false],
    ['https://a.test', undefined, false],
  ])('page %s, server %s: %s', (origin, host, expected) => expect(isSameHost(origin, host)).toBe(expected));
});
