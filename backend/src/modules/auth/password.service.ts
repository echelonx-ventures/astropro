import { Injectable } from '@nestjs/common';
import { pbkdf2, randomBytes, timingSafeEqual } from 'crypto';
import { promisify } from 'util';

const derive = promisify(pbkdf2);
const ITERATIONS = 100_000;
const KEY_LENGTH = 64;

/** Stored as {salt:<hex>,hash:<hex>}. */
@Injectable()
export class PasswordService {
  async hash(password: string): Promise<string> {
    const salt = randomBytes(16).toString('hex');
    const hash = await derive(password, salt, ITERATIONS, KEY_LENGTH, 'sha256');
    return `{salt:${salt},hash:${hash.toString('hex')}}`;
  }

  async verify(password: string, storedHash: string): Promise<boolean> {
    const match = storedHash.match(/^{salt:([0-9a-f]+),hash:([0-9a-f]+)}$/i);
    if (!match) return false;
    const [, salt, hash] = match;
    const expected = Buffer.from(hash, 'hex');
    const actual = await derive(password, salt, ITERATIONS, KEY_LENGTH, 'sha256');
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }
}
