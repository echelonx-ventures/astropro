import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { currentTenantId } from '../../database/tenant-scope';
import { RedisService } from '../../redis/redis.service';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';

const DAY_SECONDS = 86_400;

/** Every answer of the AI costs the site money, so there is an end to it each day. */
@Injectable()
export class AiAllowance {
  private readonly logger = new Logger(AiAllowance.name);

  constructor(
    private readonly redis: RedisService,
    private readonly settings: PlatformSettingsService,
  ) {}

  /** One question in the chat, counted for each person. */
  async useMessage(userId: string): Promise<void> {
    const most = await this.settings.getNumber('ai.messages_per_day', 100);
    if ((await this.count(`chat:${userId}`)) <= most) return;
    throw new HttpException('You have reached the number of questions for today. Please continue tomorrow', HttpStatus.TOO_MANY_REQUESTS);
  }

  /** One photo. Visitors need no account for it, so all of them together share the number. */
  async usePhoto(): Promise<void> {
    const most = await this.settings.getNumber('ai.photos_per_day', 200);
    const used = await this.count('photo');
    if (used <= most) return;
    if (used === most + 1) this.logger.error(`Tenant ${currentTenantId()} reached its limit of ${most} photo readings for today`);
    throw new HttpException('No more photos can be read today. Please choose the features yourself', HttpStatus.TOO_MANY_REQUESTS);
  }

  /** Counted before the AI is asked, so that many requests at the same moment do not help. */
  private count(what: string): Promise<number> {
    const day = new Date().toISOString().slice(0, 10);
    return this.redis.increment(`ai:${what}:${currentTenantId()}:${day}`, DAY_SECONDS);
  }
}
