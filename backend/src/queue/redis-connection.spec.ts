import { bullConnectionFromEnv } from './redis-connection';

const env = (vars: Record<string, string>) => (key: string) => vars[key];

describe('bullConnectionFromEnv', () => {
  it('reads host, port and password from REDIS_URL (production compose)', () => {
    expect(bullConnectionFromEnv(env({ REDIS_URL: 'redis://:s3cr%40t@redis:6379' }))).toEqual({
      host: 'redis',
      port: 6379,
      username: undefined,
      password: 's3cr@t',
      db: undefined,
      tls: undefined,
    });
  });

  it('enables TLS for rediss:// URLs and picks the database index', () => {
    const conn = bullConnectionFromEnv(env({ REDIS_URL: 'rediss://user:pw@cache.example.com:6380/2' }));
    expect(conn).toMatchObject({ host: 'cache.example.com', port: 6380, username: 'user', password: 'pw', db: 2, tls: {} });
  });

  it('falls back to REDIS_HOST / REDIS_PORT / REDIS_PASSWORD when REDIS_URL is unset', () => {
    expect(
      bullConnectionFromEnv(env({ REDIS_HOST: 'localhost', REDIS_PORT: '6380', REDIS_PASSWORD: 'dev' })),
    ).toEqual({ host: 'localhost', port: 6380, password: 'dev', tls: undefined });
  });
});
