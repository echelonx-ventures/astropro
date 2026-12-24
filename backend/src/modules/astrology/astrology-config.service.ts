import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { PrismaService } from '../../database/prisma.service';

/**
 * AstrologyConfigService — single source of truth for every tunable in the
 * astrology engines. "100% configurable": every engine reads its constants
 * (ayanamsa, house system, zodiac type, aspect orbs, tarot deck, Chinese
 * calendar mode, physiognomy school, ...) from this service.
 *
 * - get(key) reads one setting, with a default.
 * - override(partial) changes settings at runtime (deep-merged, unknown keys ignored).
 *   Every value is validated against a schema before it is applied; anything
 *   invalid throws BadRequestException and leaves the settings untouched.
 * - reset() restores all defaults.
 * - snapshot() returns the full settings plus a version counter.
 *
 * Persistence: after every override/reset the settings are stored in the
 * platform_settings table (key 'astrology'); without a database they fall back
 * to a JSON file under ASTROLOGY_CONFIG_FILE / .astrology-config.json so the
 * configuration survives a restart. Stored settings are restored on boot.
 */

export interface WesternAspectOrbs {
  conjunction: number;
  sextile: number;
  square: number;
  trine: number;
  opposition: number;
}

export interface AstrologySettings {
  /** Ayanamsa for sidereal conversion (Vedic engines) */
  ayanamsa: 'Lahiri' | 'Raman' | 'Kochi' | 'Fagan' | 'None';
  /** Swiss Ephemeris house-system flag for the Vedic + Western engines */
  houseSystem: 'P' | 'K' | 'W' | 'E' | 'R';
  /** Zodiac type for the Western engine */
  zodiacSystem: 'Tropical' | 'Sidereal' | 'Constellation';
  /** Western aspect orbs in degrees, keyed by aspect type */
  westernAspectOrbs: WesternAspectOrbs;
  /** Whether the Western chart includes Rahu/Ketu (North Indian style nodes) */
  westernIncludeNodes: boolean;
  /** Tarot deck flavour returned with each card */
  tarotDeck: 'Marseille' | 'Rider-Waite' | 'Thoth';
  /** Default spread orientation rule */
  tarotReversedChance: number; // 0..1
  /** Chinese calendar mode */
  chineseCalendar: 'Standard' | 'Lunar' | 'Solar';
  /** Chinese element cycle order used for compatibility scoring */
  chineseElementCycle: 'generative' | 'destructive';
  /** Physiognomy school of face reading */
  physiognomySchool: 'Samudrika' | 'Chinese' | 'Western';
  /** Palmistry school of palm reading */
  palmistrySchool: 'Hast Rekha' | 'Chinese' | 'Western';
  /** Default geo for charts without explicit location (India centre) */
  defaultGeo: { latitude: number; longitude: number };
  /** Maximum number of horoscope entries returned */
  horoscopeLimit: number;
  /** Number of muhurta windows to evaluate */
  muhurtaWindows: number;
}

export interface ConfigSnapshot {
  version: number;
  settings: AstrologySettings;
}

/** Platform-settings row key used to persist the astrology configuration. */
export const ASTROLOGY_CONFIG_KEY = 'astrology';

type Validator = (value: unknown) => unknown;

function oneOf<K extends string>(...allowed: K[]): Validator {
  return (value) => {
    if (typeof value !== 'string' || !allowed.includes(value as K)) {
      throw new BadRequestException(
        `Invalid value: expected one of ${allowed.join(', ')}${typeof value === 'string' ? `, got '${value}'` : ''}`,
      );
    }
    return value;
  };
}

function numberInRange(min: number, max: number, integer = false): Validator {
  return (value) => {
    if (typeof value !== 'number' || Number.isNaN(value)) {
      throw new BadRequestException('Invalid value: expected a number');
    }
    if (integer && !Number.isInteger(value)) {
      throw new BadRequestException('Invalid value: expected an integer');
    }
    if (value < min || value > max) {
      throw new BadRequestException(
        `Invalid value: ${integer ? 'integer' : 'number'} must be between ${min} and ${max}, got ${value}`,
      );
    }
    return value;
  };
}

function boolean(): Validator {
  return (value) => {
    if (typeof value !== 'boolean') {
      throw new BadRequestException('Invalid value: expected a boolean');
    }
    return value;
  };
}

function geo(): Validator {
  return (value) => {
    const v = value as { latitude?: unknown; longitude?: unknown };
    if (typeof v !== 'object' || v === null || Array.isArray(v)) {
      throw new BadRequestException('Invalid value: expected { latitude, longitude }');
    }
    const lat = numberInRange(-90, 90)(v.latitude);
    const lng = numberInRange(-180, 180)(v.longitude);
    return { latitude: lat as number, longitude: lng as number };
  };
}

const ORB_KEYS = ['conjunction', 'sextile', 'square', 'trine', 'opposition'] as const;

function aspectOrbs(): Validator {
  return (value) => {
    const v = value as Record<string, unknown>;
    if (typeof v !== 'object' || v === null || Array.isArray(v)) {
      throw new BadRequestException('Invalid value: expected aspect orbs object');
    }
    const result: Record<string, number> = {};
    for (const key of ORB_KEYS) {
      if (key in v) {
        result[key] = numberInRange(0, 45)(v[key]) as number;
      } else {
        throw new BadRequestException(`Invalid value: missing aspect orb '${key}'`);
      }
    }
    return result;
  };
}

/**
 * Per-key validation schema. Every setting has an explicit rule, so nothing
 * can be hard-coded past a check: invalid values are rejected before they are
 * applied and the whole override is atomic.
 */
const SCHEMAS: Record<keyof AstrologySettings, Validator> = {
  ayanamsa: oneOf('Lahiri', 'Raman', 'Kochi', 'Fagan', 'None'),
  houseSystem: oneOf('P', 'K', 'W', 'E', 'R'),
  zodiacSystem: oneOf('Tropical', 'Sidereal', 'Constellation'),
  westernAspectOrbs: aspectOrbs(),
  westernIncludeNodes: boolean(),
  tarotDeck: oneOf('Marseille', 'Rider-Waite', 'Thoth'),
  tarotReversedChance: numberInRange(0, 1),
  chineseCalendar: oneOf('Standard', 'Lunar', 'Solar'),
  chineseElementCycle: oneOf('generative', 'destructive'),
  physiognomySchool: oneOf('Samudrika', 'Chinese', 'Western'),
  palmistrySchool: oneOf('Hast Rekha', 'Chinese', 'Western'),
  defaultGeo: geo(),
  horoscopeLimit: numberInRange(1, 31, true),
  muhurtaWindows: numberInRange(1, 100, true),
};

@Injectable()
export class AstrologyConfigService {
  private readonly logger = new Logger(AstrologyConfigService.name);
  private settings: AstrologySettings;
  private version = 1;

  private static readonly DEFAULTS: AstrologySettings = {
    ayanamsa: 'Lahiri',
    houseSystem: 'P',
    zodiacSystem: 'Tropical',
    westernAspectOrbs: {
      conjunction: 8,
      sextile: 4,
      square: 6,
      trine: 6,
      opposition: 8,
    },
    westernIncludeNodes: false,
    tarotDeck: 'Marseille',
    tarotReversedChance: 0.35,
    chineseCalendar: 'Standard',
    chineseElementCycle: 'generative',
    physiognomySchool: 'Samudrika',
    palmistrySchool: 'Hast Rekha',
    defaultGeo: { latitude: 20.5937, longitude: 78.9629 },
    horoscopeLimit: 7,
    muhurtaWindows: 8,
  };

  /**
   * Prisma is optional: when the database module is unavailable the service
   * persists to a JSON file instead (and never crashes on boot).
   */
  constructor(@Optional() private readonly prisma?: PrismaService) {
    this.settings = { ...AstrologyConfigService.DEFAULTS };
  }

  get<K extends keyof AstrologySettings>(key: K): AstrologySettings[K] {
    return this.settings[key];
  }

  override(partial: Partial<AstrologySettings>): void {
    if (typeof partial !== 'object' || partial === null || Array.isArray(partial)) {
      throw new BadRequestException('Override payload must be an object');
    }

    // Validate the WHOLE payload first so a bad value never half-applies.
    const merged = this.clone(this.settings);
    for (const key of Object.keys(partial) as (keyof AstrologySettings)[]) {
      if (!(key in AstrologyConfigService.DEFAULTS)) continue; // unknown keys ignored
      const schema = SCHEMAS[key];
      if (key === 'westernAspectOrbs' || key === 'defaultGeo') {
        // Nested objects merge with the current value, then validate as a whole.
        const incoming = partial[key];
        if (typeof incoming !== 'object' || incoming === null) {
          throw new BadRequestException(`Invalid value for '${key}': expected an object`);
        }
        merged[key] = schema({ ...(merged[key] as object), ...(incoming as object) }) as never;
      } else {
        merged[key] = schema(partial[key]) as never;
      }
    }

    this.settings = merged;
    this.version += 1;
    void this.persist();
  }

  reset(): void {
    this.settings = this.clone(AstrologyConfigService.DEFAULTS);
    this.version += 1;
    void this.persist();
  }

  snapshot(): ConfigSnapshot {
    return { version: this.version, settings: this.clone(this.settings) };
  }

  /** Restore persisted settings (DB row, else JSON file). Invalid rows are ignored. */
  async restore(): Promise<void> {
    const stored = await this.load();
    if (!stored) return;
    try {
      const validated = this.validateSettings(stored);
      this.settings = validated;
      this.logger.log('Restored astrology configuration from storage');
    } catch {
      this.logger.warn('Stored astrology configuration is invalid; keeping defaults');
    }
  }

  /** Deep clone of a settings object (plain JSON data). */
  private clone(settings: AstrologySettings): AstrologySettings {
    return JSON.parse(JSON.stringify(settings)) as AstrologySettings;
  }

  /** Validate a full settings object against the schema (used for restore). */
  private validateSettings(raw: unknown): AstrologySettings {
    const source = raw as Record<string, unknown>;
    if (typeof source !== 'object' || source === null) {
      throw new BadRequestException('Stored configuration is not an object');
    }
    const result = { ...AstrologyConfigService.DEFAULTS } as AstrologySettings;
    for (const key of Object.keys(AstrologyConfigService.DEFAULTS) as (keyof AstrologySettings)[]) {
      if (key in source) {
        result[key] = SCHEMAS[key](source[key]) as never;
      }
    }
    return result;
  }

  private async persist(): Promise<void> {
    const payload = JSON.stringify(this.settings);
    try {
      if (this.prisma) {
        await this.prisma.platform.platformSetting.upsert({
          where: { key: ASTROLOGY_CONFIG_KEY },
          update: { value: this.settings as object },
          create: {
            key: ASTROLOGY_CONFIG_KEY,
            value: this.settings as object,
            description: 'Astrology engine configuration',
            isPublic: false,
          },
        });
        return;
      }
    } catch (e) {
      this.logger.warn(`Could not persist astrology config to database: ${(e as Error).message}`);
    }
    try {
      fs.writeFileSync(this.fileConfigPath(), payload, 'utf8');
    } catch (e) {
      this.logger.warn(`Could not persist astrology config to file: ${(e as Error).message}`);
    }
  }

  private async load(): Promise<unknown | null> {
    if (this.prisma) {
      try {
        const row = await this.prisma.platform.platformSetting.findUnique({
          where: { key: ASTROLOGY_CONFIG_KEY },
        });
        if (row?.value) return row.value;
      } catch (e) {
        this.logger.warn(`Could not load astrology config from database: ${(e as Error).message}`);
      }
    }
    try {
      const file = this.fileConfigPath();
      if (fs.existsSync(file)) {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
      }
    } catch (e) {
      this.logger.warn(`Could not load astrology config from file: ${(e as Error).message}`);
    }
    return null;
  }

  private fileConfigPath(): string {
    return (
      process.env.ASTROLOGY_CONFIG_FILE ||
      path.join(process.cwd(), '.astrology-config.json')
    );
  }
}