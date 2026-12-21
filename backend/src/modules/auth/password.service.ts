import { Injectable, BadRequestException } from '@nestjs/common';
import * as crypto from 'crypto';

@Injectable()
export class PasswordService {
  private readonly saltRounds = 12; // kept for docs/reference; not used by crypto PBKDF2
  private readonly iterations = 100000;
  private readonly keylen = 64;

  async hash(password: string): Promise<string> {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto
      .pbkdf2Sync(password, salt, this.iterations, this.keylen, 'sha256')
      .toString('hex');
    return `{salt:${salt},hash:${hash}}`;
  }

  async verify(password: string, storedHash: string): Promise<boolean> {
    // storedHash format: {salt:<hex>,hash:<hex>}
    const match = storedHash.match(/^{salt:([0-9a-f]+),hash:([0-9a-f]+)}$/i);
    if (!match) return false;

    const [, salt, storedHashValue] = match;
    const newHash = crypto
      .pbkdf2Sync(password, salt, this.iterations, this.keylen, 'sha256')
      .toString('hex');

    return newHash === storedHashValue;
  }
}
