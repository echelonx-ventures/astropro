import { BadRequestException, HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { createHash, randomInt } from 'crypto';
import { currentTenantId } from '../../database/tenant-scope';
import { RedisService } from '../../redis/redis.service';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';

export const CODE_MINUTES = 10;
const TRIES = 5;
const PER_ADDRESS_AND_HOUR = 10;

/** Digits with the country code, such as +919876543210. With one country code, it can be left out. */
export function readPhone(input: string, prefixes: string[]): string | null {
  let number = input.replace(/[\s().-]/g, '').replace(/^00/, '+');
  if (!number.startsWith('+') && prefixes.length === 1) number = prefixes[0] + number.replace(/^0/, '');
  return /^\+[1-9]\d{7,14}$/.test(number) ? number : null;
}

/** One-time codes that show that an email address or a mobile number belongs to somebody. */
@Injectable()
export class SignInCodes {
  private readonly logger = new Logger(SignInCodes.name);

  constructor(
    private readonly redis: RedisService,
    private readonly settings: PlatformSettingsService,
  ) {}

  /** `purpose` keeps a code for one thing from being used for another. A new code replaces the last one. */
  async create(purpose: string, to: string): Promise<string> {
    const isPhone = to.startsWith('+');
    if ((await this.redis.increment(this.key('sent', to), 3600)) > PER_ADDRESS_AND_HOUR) {
      throw new HttpException('Too many codes. Please try again in an hour', HttpStatus.TOO_MANY_REQUESTS);
    }
    if (isPhone) {
      // Somebody could otherwise run up a bill by asking for codes for thousands of numbers.
      const most = await this.settings.getNumber('signin.sms_per_day', 200);
      const day = new Date().toISOString().slice(0, 10);
      if ((await this.redis.increment(`codes:sms:${currentTenantId()}:${day}`, 86_400)) > most) {
        this.logger.error(`Tenant ${currentTenantId()} reached its limit of ${most} SMS codes for today`);
        throw new HttpException('No more codes can be sent by SMS today. Please choose another way', HttpStatus.TOO_MANY_REQUESTS);
      }
    }
    const code = String(randomInt(1_000_000)).padStart(6, '0');
    const key = this.key(purpose, to);
    await this.redis.del(`${key}:tries`);
    await this.redis.setex(key, CODE_MINUTES * 60, this.hash(code));
    // Usually no service is set up during development.
    if (process.env.NODE_ENV === 'development') console.log(`Code for ${to}: ${code}`);
    return code;
  }

  /** A code works once, and is worthless after some wrong tries. */
  async use(purpose: string, to: string, code: string): Promise<void> {
    const key = this.key(purpose, to);
    // Counted before the check, so that many tries at the same moment do not help.
    if ((await this.redis.increment(`${key}:tries`, CODE_MINUTES * 60)) > TRIES) {
      throw new BadRequestException('Too many wrong codes. Please ask for a new one');
    }
    const wrong = () => new BadRequestException('The code is wrong or has expired');
    if ((await this.redis.get(key)) !== this.hash(code)) throw wrong();
    if (!(await this.redis.take(key))) throw wrong();
  }

  private key(purpose: string, to: string) {
    return `codes:${purpose}:${currentTenantId()}:${this.hash(to)}`;
  }

  private hash(text: string) {
    return createHash('sha256').update(text).digest('hex');
  }
}
