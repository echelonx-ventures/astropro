import { Injectable } from '@nestjs/common';

/**
 * AstrologyConfigService — single source of truth for every tunable in the
 * astrology engines. "100% configurable": every engine reads its constants
 * (ayanamsa, house system, zodiac type, aspect orbs, tarot deck, Chinese
 * calendar mode, physiognomy school, ...) from this service.
 *
 * - get(key) reads one setting, with a default.
 * - override(partial) changes settings at runtime (deep-merged, unknown keys ignored).
 * - reset() restores all defaults.
 * - snapshot() returns the full settings plus a version counter.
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

@Injectable()
export class AstrologyConfigService {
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

  constructor() {
    this.settings = { ...AstrologyConfigService.DEFAULTS };
  }

  get<K extends keyof AstrologySettings>(key: K): AstrologySettings[K] {
    return this.settings[key];
  }

  override(partial: Partial<AstrologySettings>): void {
    // Only known keys are accepted; nested objects (aspect orbs) are merged.
    for (const key of Object.keys(partial) as (keyof AstrologySettings)[]) {
      if (!(key in AstrologyConfigService.DEFAULTS)) continue;
      if (
        key === 'westernAspectOrbs' &&
        typeof partial.westernAspectOrbs === 'object' &&
        partial.westernAspectOrbs !== null
      ) {
        this.settings.westernAspectOrbs = {
          ...this.settings.westernAspectOrbs,
          ...partial.westernAspectOrbs,
        };
      } else if (key === 'defaultGeo' && typeof partial.defaultGeo === 'object' && partial.defaultGeo !== null) {
        this.settings.defaultGeo = { ...this.settings.defaultGeo, ...partial.defaultGeo };
      } else {
        (this.settings as any)[key] = partial[key];
      }
    }
    this.version += 1;
  }

  reset(): void {
    this.settings = { ...AstrologyConfigService.DEFAULTS };
    this.version += 1;
  }

  snapshot(): ConfigSnapshot {
    return { version: this.version, settings: { ...this.settings } };
  }
}