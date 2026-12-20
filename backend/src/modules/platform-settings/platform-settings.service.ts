import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

/**
 * PlatformSettingsService — reads the platform_settings table (written by the
 * admin settings API / initializeDefaultSettings) so business logic never
 * hard-codes tunables. Values are cached in memory with a TTL and every read
 * falls back to a built-in default when the row is missing, invalid or the
 * database is unavailable.
 *
 * Keys follow the seeded convention: feature.enable_reviews,
 * appointment.cancellation_window_hours, payment.platform_fee_percentage,
 * consultant.payout_minimum_usd, referral.code_prefix, referral.max_uses,
 * referral.reward_usd, meeting.provider, payment.default_gateway, ...
 */
export interface SettingsSnapshot {
  values: Record<string, unknown>;
  /** Epoch ms of the last successful DB load. */
  loadedAt: number;
}

@Injectable()
export class PlatformSettingsService {
  private readonly logger = new Logger(PlatformSettingsService.name);
  private values: Record<string, unknown> = {};
  private defaults: Record<string, unknown> = {};
  private loadedAt = 0;
  private readonly ttlMs: number;
  private loading: Promise<void> | null = null;

  constructor(
    @Optional() private readonly prisma?: PrismaService,
    ttlMs = 30_000,
  ) {
    this.ttlMs = ttlMs;
  }

  /** Register built-in defaults (merged with DB rows; DB wins). */
  setDefaults(defaults: Record<string, unknown>): void {
    this.defaults = { ...this.defaults, ...defaults };
  }

  /** Force a re-read from the database (used by the admin settings API). */
  invalidate(): void {
    this.loadedAt = 0;
  }

  snapshot(): SettingsSnapshot {
    return { values: { ...this.values }, loadedAt: this.loadedAt };
  }

  private async load(): Promise<void> {
    if (!this.prisma) return;
    try {
      const rows = await this.prisma.platformSetting.findMany();
      const values: Record<string, unknown> = {};
      for (const row of rows) values[row.key] = row.value;
      this.values = values;
      this.loadedAt = Date.now();
    } catch (e) {
      this.logger.warn(`Could not load platform settings: ${(e as Error).message}`);
    }
  }

  private async ensureFresh(): Promise<void> {
    if (Date.now() - this.loadedAt < this.ttlMs && Object.keys(this.values).length > 0) {
      return;
    }
    if (!this.loading) {
      this.loading = this.load().finally(() => {
        this.loading = null;
      });
    }
    await this.loading;
  }

  /** Effective value for a key: DB row > registered default > provided fallback. */
  private effective(key: string, fallback: unknown): unknown {
    if (key in this.values) return this.values[key];
    if (key in this.defaults) return this.defaults[key];
    return fallback;
  }

  async getBoolean(key: string, fallback: boolean): Promise<boolean> {
    await this.ensureFresh();
    const value = this.effective(key, fallback);
    return typeof value === 'boolean' ? value : fallback;
  }

  async getNumber(key: string, fallback: number): Promise<number> {
    await this.ensureFresh();
    const value = this.effective(key, fallback);
    const num = typeof value === 'string' ? parseFloat(value) : value;
    return typeof num === 'number' && Number.isFinite(num) ? num : fallback;
  }

  async getString(key: string, fallback: string): Promise<string> {
    await this.ensureFresh();
    const value = this.effective(key, fallback);
    return typeof value === 'string' && value.length > 0 ? value : fallback;
  }

  /** All effective values (DB rows merged over defaults). */
  async getAll(): Promise<Record<string, unknown>> {
    await this.ensureFresh();
    return { ...this.defaults, ...this.values };
  }
}