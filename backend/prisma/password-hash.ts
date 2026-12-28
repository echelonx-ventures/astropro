import { pbkdf2Sync, randomBytes } from 'crypto';

/**
 * Hashes a password for the seed scripts, in exactly the format
 * src/modules/auth/password.service.ts verifies. It lives next to the seeds so
 * the Docker build keeps emitting dist/seed/seed.js; password-hash.spec.ts
 * fails if the two ever drift apart.
 */
export function hashSeedPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = pbkdf2Sync(password, salt, 600_000, 32, 'sha256').toString('hex');
  return `{salt:${salt},hash:${hash},n:600000}`;
}
