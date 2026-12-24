import { MAIN_TENANT_ID, storage } from '../../database/tenant-scope';
import { BadRequestException, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { CryptoService, EncryptedData } from '../../common/crypto/crypto.service';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../redis/redis.service';
import { permissionOf } from '../tenants/tenant-access.service';
import { idsInPath } from '../../database/tenant-sites.service';
import { platformServiceArea } from '../tenants/permissions';
import { SETTING_GROUPS, SettingDefinition, SettingGroup, settingProblem, SETTINGS, TENANT_GROUPS } from './settings-catalog';

const CHANGED_CHANNEL = 'settings:changed';
/** In case a message from Redis got lost. */
const RELOAD_MS = 60_000;

interface Saved {
  values: Map<string, unknown>;
  /** Saved keys that CRYPTO_MASTER_KEY does not open. */
  unreadable: Set<string>;
}

interface TenantSaved extends Saved {
  /** Groups for which it may use the platform's keys. */
  mayShare: Set<string>;
}

export interface SettingChange {
  setting: SettingDefinition;
  value: unknown;
}

/**
 * Settings that a super admin can change while the site runs (settings-catalog.ts),
 * stored in the table platform_settings.
 *
 * - Those with a `config` path are written into ConfigService, over the value
 *   from the environment. So payments, email and the rest read them as before.
 * - The others are read here with getBoolean, getNumber and getString.
 * - Those that tenants have for themselves (`forTenants`) are looked up in
 *   ConfigService for the tenant of the moment, every time they are read. So
 *   the code that uses a key cannot take the key of somebody else by mistake.
 *
 * Every process keeps its own copy and loads it again when Redis says that
 * something changed.
 */
@Injectable()
export class PlatformSettingsService implements OnModuleInit, OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(PlatformSettingsService.name);
  private platform: Saved = { values: new Map(), unreadable: new Set() };
  private tenants = new Map<string, TenantSaved>();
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
    for (const group of TENANT_GROUPS) for (const setting of group.settings) this.lookUp(group, setting);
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
    const value = this.platform.values.get(key);
    return typeof value === 'boolean' ? value : fallback;
  }

  async getNumber(key: string, fallback: number): Promise<number> {
    const value = this.platform.values.get(key);
    return typeof value === 'number' ? value : fallback;
  }

  async getString(key: string, fallback: string): Promise<string> {
    const value = this.platform.values.get(key);
    return typeof value === 'string' && value ? value : fallback;
  }

  /** For the settings page. A secret is only ever described, never included. */
  describe() {
    return SETTING_GROUPS.map((group) => ({
      ...group,
      settings: group.settings.map((setting) => this.describeSetting(setting, this.platform, this.presetOf(setting))),
    }));
  }

  /** The same for the services of one tenant. */
  describeTenant(tenantId: string) {
    return TENANT_GROUPS.map((group) => {
      const saved = this.savedOf(tenantId);
      return {
        ...group,
        usesPlatform: this.usesPlatform(tenantId, group),
        settings: group.settings.map((setting) => this.describeSetting(setting, saved, setting.isPreset ? this.platformValue(setting) : undefined)),
      };
    });
  }

  private describeSetting({ config: _config, default: _default, ...setting }: SettingDefinition, saved: Saved, preset: unknown) {
    const value = saved.values.get(setting.key);
    const isUnreadable = saved.unreadable.has(setting.key);
    return {
      ...setting,
      value: setting.type === 'secret' ? null : (value ?? preset ?? null),
      isSet: value !== undefined || (preset !== undefined && preset !== ''),
      /** Saved on the page, so that it can be removed there. */
      isSaved: value !== undefined || isUnreadable,
      isUnreadable,
    };
  }

  /** null removes what was saved, and the original value counts again. */
  async update(changes: Record<string, unknown>, adminId: string): Promise<void> {
    await this.prisma.platform.$transaction(
      this.check(changes).flatMap(({ setting, value }): Prisma.PrismaPromise<unknown>[] => {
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
              metadata: { value: this.toLog(setting, value) as Prisma.InputJsonValue },
            },
          }),
        ];
      }),
    );
    await this.changed();
  }

  /** Writes the services of a tenant. The caller has checked who may do that, and calls changed() afterwards. */
  async saveTenant(db: Prisma.TransactionClient, tenantId: string, changes: SettingChange[]): Promise<void> {
    for (const { setting, value } of changes) {
      const { key } = setting;
      if (value === null) {
        await db.tenantSetting.deleteMany({ where: { tenantId, key } });
      } else {
        const stored = this.toStored(setting, value) as Prisma.InputJsonValue;
        await db.tenantSetting.upsert({ where: { tenantId_key: { tenantId, key } }, update: { value: stored }, create: { tenantId, key, value: stored } });
      }
    }
  }

  /** Refuses settings that do not exist here and values that cannot be right. */
  check(changes: Record<string, unknown>, groups: SettingGroup[] = SETTING_GROUPS): SettingChange[] {
    return Object.entries(changes).map(([key, value]) => {
      const setting = groups.flatMap(({ settings }) => settings).find((item) => item.key === key);
      if (!setting) throw new BadRequestException(`There is no setting ${key}`);
      const problem = value === null ? null : settingProblem(setting, value);
      if (problem) throw new BadRequestException(problem);
      return { setting, value: typeof value === 'string' ? value.trim() : value };
    });
  }

  /** What a log may say about a value. */
  toLog({ type }: SettingDefinition, value: unknown): unknown {
    return value !== null && type === 'secret' ? '(secret)' : value;
  }

  /** After settings, the tree of tenants or its permissions changed: every process loads them again. */
  async changed(): Promise<void> {
    await this.load();
    await this.redis
      .publish(CHANGED_CHANNEL, '')
      .catch((error: Error) => this.logger.warn(`Other processes see the change within a minute: ${error.message}`));
  }

  private toStored({ type }: SettingDefinition, value: unknown): unknown {
    return type === 'secret' && value !== null ? this.crypto.encrypt(value as string) : value;
  }

  private async load(): Promise<void> {
    try {
      const { platformSetting, tenantSetting, tenant } = this.prisma.platform;
      const [rows, tenantRows, tenants] = await Promise.all([
        platformSetting.findMany({ select: { key: true, value: true } }),
        tenantSetting.findMany({ select: { tenantId: true, key: true, value: true } }),
        tenant.findMany({ include: { permissions: true } }),
      ]);
      this.platform = this.read(rows, this.platform);

      const byId = new Map(tenants.map((item) => [item.id, item]));
      const rowsOf = new Map<string, typeof tenantRows>();
      for (const row of tenantRows) rowsOf.set(row.tenantId, [...(rowsOf.get(row.tenantId) ?? []), row]);
      this.tenants = new Map(
        tenants.map(({ id, path }) => {
          const chain = idsInPath(path).map((above) => byId.get(above)!);
          const mayShare = TENANT_GROUPS.filter(
            (group) => group.forTenants === 'shared' && permissionOf(chain, platformServiceArea(group.id)).level === 'CHANGE',
          );
          return [id, { ...this.read(rowsOf.get(id) ?? [], this.tenants.get(id)), mayShare: new Set(mayShare.map((group) => group.id)) }];
        }),
      );
    } catch (error) {
      this.logger.warn(`Settings could not be loaded, the last known ones stay: ${(error as Error).message}`);
      return;
    }

    const isLookedUp = new Set(TENANT_GROUPS.flatMap(({ settings }) => settings));
    for (const setting of SETTINGS.values()) {
      if (setting.config && !isLookedUp.has(setting)) this.configure(setting.config, this.platformValue(setting));
    }
  }

  private read(rows: Array<{ key: string; value: unknown }>, before?: Saved): Saved {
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
        if (!before?.unreadable.has(key)) this.logger.error(`${key} cannot be read: was CRYPTO_MASTER_KEY changed?`);
      }
    }
    return { values, unreadable };
  }

  private presetOf({ config, default: preset }: SettingDefinition): unknown {
    return config ? this.fromEnvironment.get(config) : preset;
  }

  private platformValue(setting: SettingDefinition): unknown {
    return this.platform.values.get(setting.key) ?? this.presetOf(setting);
  }

  /** A tenant that is not known yet has nothing, and may use nothing. */
  private savedOf(tenantId: string): TenantSaved {
    return this.tenants.get(tenantId) ?? { values: new Map(), unreadable: new Set(), mayShare: new Set() };
  }

  /** All or nothing: the platform's keys are never mixed with an account of the tenant. */
  private usesPlatform(tenantId: string, group: SettingGroup): boolean {
    const { values, unreadable, mayShare } = this.savedOf(tenantId);
    const hasOwnKey = group.settings.some(({ key, type }) => type === 'secret' && (values.has(key) || unreadable.has(key)));
    return mayShare.has(group.id) && !hasOwnKey;
  }

  private tenantValue(tenantId: string, group: SettingGroup, setting: SettingDefinition): unknown {
    const own = this.savedOf(tenantId).values.get(setting.key);
    if (setting.isOwnAlways) return own;
    if (this.usesPlatform(tenantId, group)) return this.platformValue(setting);
    return own ?? (setting.isPreset ? this.platformValue(setting) : undefined);
  }

  /** Makes ConfigService answer for the tenant of the moment. */
  private lookUp(group: SettingGroup, setting: SettingDefinition) {
    const [section, name] = setting.config!.split('.');
    const settings = this.config.get<Record<string, unknown>>(section);
    if (!settings) return;
    Object.defineProperty(settings, name, {
      configurable: true,
      enumerable: true,
      get: () => {
        const tenantId = storage.getStore()?.tenantId ?? MAIN_TENANT_ID;
        return tenantId === MAIN_TENANT_ID ? this.platformValue(setting) : this.tenantValue(tenantId, group, setting);
      },
    });
  }

  /** ConfigService.set() would copy secrets into process.env, as text. */
  private configure(path: string, value: unknown) {
    const [section, name] = path.split('.');
    const settings = this.config.get<Record<string, unknown>>(section);
    if (settings) settings[name] = value;
  }
}
