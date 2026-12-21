import type { ConnectionOptions } from 'bullmq';

/**
 * BullMQ connection options.
 *
 * Production (docker-compose.prod.yml) only sets REDIS_URL, e.g.
 * `redis://:password@redis:6379` or `rediss://...` for TLS. The discrete
 * REDIS_HOST / REDIS_PORT / REDIS_PASSWORD variables are still honoured as a
 * fallback for local setups that use them.
 */
export function bullConnectionFromEnv(
  get: (key: string) => string | undefined,
): ConnectionOptions {
  const tlsFlag = get('REDIS_TLS') === 'true';
  const url = get('REDIS_URL');

  if (url) {
    const parsed = new URL(url);
    const db = parsed.pathname && parsed.pathname.length > 1 ? Number(parsed.pathname.slice(1)) : undefined;
    return {
      host: parsed.hostname || 'localhost',
      port: parsed.port ? Number(parsed.port) : 6379,
      username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
      password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
      db: Number.isInteger(db) ? db : undefined,
      tls: parsed.protocol === 'rediss:' || tlsFlag ? {} : undefined,
    };
  }

  return {
    host: get('REDIS_HOST') || 'localhost',
    port: parseInt(get('REDIS_PORT') || '6379', 10),
    password: get('REDIS_PASSWORD') || undefined,
    tls: tlsFlag ? {} : undefined,
  };
}
