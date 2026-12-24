import { MAIN_TENANT_ID } from '../../database/tenant-scope';
import { BadRequestException, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { CryptoService, EncryptedData } from '../../common/crypto/crypto.service';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../redis/redis.service';
import { SETTING_GROUPS, SettingDefinition, settingProblem, SETTINGS } from './settings-catalog';

const CHANGED_CHANNEL = 'settings:changed';
/** In case a message from Redis got lost. */
const RELOAD_MS = 60_000;

/**
 * Settings that a super admin can change while the site runs (settings-catalog.ts),
 * stored in the table platform_settings.
 *
 * - Those with a `config` path are written into ConfigService, over the value
 *   from the environment. So payments, email and the rest read them as before.
 * - The others are read here with getBoolean, getNumber and getString.
 *
 * Every process keeps its own copy and loads it again when Redis says that
 * something changed.
 */
@Injectable()
export class PlatformSettingsService implements OnModuleInit, OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(PlatformSettingsService.name);
  private values = new Map<string, unknown>();
  /** Saved keys that CRYPTO_MASTER_KEY does not open. */
  private unreadable = new Set<string>();
  private readonly fromEnvironment = new Map<string, unknown>();
  private timer?: NodeJS.Timeout;

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    private crypto: CryptoService,
    private redis: RedisService,
  ) {}

  /** This module is global, so it is ready before the modules that need the keys. */
  async onModuleInit() {
    for (const { config } of SETTINGS.values()) {
      if (config) this.fromEnvironment.set(config, this.config.get(config));
    }
    await this.load();
  }

  onApplicationBootstrap() {
    this.redis
      .subscribe(CHANGED_CHANNEL, () => void this.load())
      .catch((error: Error) => this.logger.error(`Changed settings arrive up to a minute late: ${error.message}`));
    this.timer = setInterval(() => void this.load(), RELOAD_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async getBoolean(key: string, fallback: boolean): Promise<boolean> {
    const value = this.values.get(key);
    return typeof value === 'boolean' ? value : fallback;
  }

  async getNumber(key: string, fallback: number): Promise<number> {
    const value = this.values.get(key);
    return typeof value === 'number' ? value : fallback;
  }

  async getString(key: string, fallback: string): Promise<string> {
    const value = this.values.get(key);
    return typeof value === 'string' && value ? value : fallback;
  }

  /** For the settings page. A secret is only ever described, never included. */
  describe() {
    return SETTING_GROUPS.map((group) => ({
      ...group,
      settings: group.settings.map(({ config, default: preset, ...setting }) => {
        const saved = this.values.has(setting.key);
        const initial = config ? this.fromEnvironment.get(config) : preset;
        const isSet = saved || (initial !== undefined && initial !== '');
        return {
          ...setting,
          value: setting.type === 'secret' ? null : (this.values.get(setting.key) ?? initial ?? null),
          isSet,
          /** Saved on the page, so that it can be removed there. */
          isSaved: saved || this.unreadable.has(setting.key),
          isUnreadable: this.unreadable.has(setting.key),
        };
      }),
    }));
  }

  /** null removes what was saved, and the original value counts again. */
  async update(changes: Record<string, unknown>, adminId: string): Promise<void> {
    const entries = Object.entries(changes).map(([key, value]) => {
      const setting = SETTINGS.get(key);
      if (!setting) throw new BadRequestException(`There is no setting ${key}`);
      const problem = value === null ? null : settingProblem(setting, value);
      if (problem) throw new BadRequestException(problem);
      return { setting, value: typeof value === 'string' ? value.trim() : value };
    });

    await this.prisma.platform.$transaction(
      entries.flatMap(({ setting, value }): Prisma.PrismaPromise<unknown>[] => {
        const { key, label } = setting;
        const stored = this.toStored(setting, value) as Prisma.InputJsonValue;
        return [
          value === null
            ? this.prisma.platform.platformSetting.deleteMany({ where: { key } })
            : this.prisma.platform.platformSetting.upsert({
                where: { key },
                update: { value: stored, description: label },
                create: { key, value: stored, description: label },
              }),
          this.prisma.platform.auditLog.create({
            data: {
              tenantId: MAIN_TENANT_ID,
              userId: adminId,
              action: 'SETTING_CHANGE',
              entityType: 'PlatformSetting',
              entityId: key,
              metadata: {
                value: (value !== null && setting.type === 'secret' ? '(secret)' : value) as Prisma.InputJsonValue,
              },
            },
          }),
        ];
      }),
    );

    await this.load();
    await this.redis
      .publish(CHANGED_CHANNEL, '')
      .catch((error: Error) => this.logger.warn(`Other processes see the change within a minute: ${error.message}`));
  }

  private toStored({ type }: SettingDefinition, value: unknown): unknown {
    return type === 'secret' && value !== null ? this.crypto.encrypt(value as string) : value;
  }

  private async load(): Promise<void> {
    let rows: Array<{ key: string; value: unknown }>;
    try {
      rows = await this.prisma.platform.platformSetting.findMany({ select: { key: true, value: true } });
    } catch (error) {
      this.logger.warn(`Settings could not be loaded, the last known ones stay: ${(error as Error).message}`);
      return;
    }

    const values = new Map<string, unknown>();
    const unreadable = new Set<string>();
    for (const { key, value } of rows) {
      const setting = SETTINGS.get(key);
      try {
        const readable = setting?.type === 'secret' ? this.crypto.decrypt(value as EncryptedData) : value;
        // Older versions stored values without checking them.
        if (setting && settingProblem(setting, readable) === null) values.set(key, readable);
      } catch {
        unreadable.add(key);
        if (!this.unreadable.has(key)) this.logger.error(`${key} cannot be read: was CRYPTO_MASTER_KEY changed?`);
      }
    }
    this.values = values;
    this.unreadable = unreadable;

    for (const { key, config } of SETTINGS.values()) {
      if (config) this.configure(config, values.get(key) ?? this.fromEnvironment.get(config));
    }
  }

  /** ConfigService.set() would copy secrets into process.env, as text. */
  private configure(path: string, value: unknown) {
    const [section, name] = path.split('.');
    const settings = this.config.get<Record<string, unknown>>(section);
    if (settings) settings[name] = value;
  }
}
