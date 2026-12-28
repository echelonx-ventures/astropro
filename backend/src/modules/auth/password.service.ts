import { Injectable } from '@nestjs/common';
import { pbkdf2, randomBytes, timingSafeEqual } from 'crypto';
import { promisify } from 'util';

const derive = promisify(pbkdf2);
/** What OWASP asks for with SHA-256. prisma/password-hash.ts has the same numbers. */
const ITERATIONS = 600_000;
const KEY_LENGTH = 32;
/** Hashes that do not say how often are from before that. */
const FIRST_ITERATIONS = 100_000;
const STORED = /^{salt:([0-9a-f]+),hash:([0-9a-f]+)(?:,n:(\d+))?}$/i;

/** Stored as {salt:<hex>,hash:<hex>,n:<iterations>}. */
@Injectable()
export class PasswordService {
  async hash(password: string): Promise<string> {
    const salt = randomBytes(16).toString('hex');
    const hash = await derive(password, salt, ITERATIONS, KEY_LENGTH, 'sha256');
    return `{salt:${salt},hash:${hash.toString('hex')},n:${ITERATIONS}}`;
  }

  async verify(password: string, storedHash: string): Promise<boolean> {
    const match = STORED.exec(storedHash);
    if (!match) return false;
    const [, salt, hash, iterations] = match;
    const expected = Buffer.from(hash, 'hex');
    const actual = await derive(password, salt, Number(iterations ?? FIRST_ITERATIONS), expected.length, 'sha256');
    return timingSafeEqual(expected, actual);
  }

  /** Then the password should be hashed again while somebody signs in with it. */
  isOutdated(storedHash: string): boolean {
    return Number(STORED.exec(storedHash)?.[3] ?? FIRST_ITERATIONS) < ITERATIONS;
  }
}
