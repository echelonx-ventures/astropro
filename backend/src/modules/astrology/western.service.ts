import { Injectable } from '@nestjs/common';
import * as swe from 'swisseph';
import { AstrologyConfigService } from './astrology-config.service';

/**
 * WesternService — tropical astrology engine.
 *
 * - Tropical zodiac (no ayanamsa subtraction; longitudes as computed).
 * - Sun..Pluto planets (optionally + Rahu/Ketu nodes when configured).
 * - Configurable house system (Placidus default, configurable via config).
 * - Major Ptolemaic aspects with configurable orbs.
 * - Retrograde detection from speed sign.
 */

export interface GeoPosition {
  latitude: number;
  longitude: number;
}

export interface WesternChartInput {
  year: number;
  month: number;
  day: number;
  hour?: number;
  minute?: number;
  geo?: GeoPosition;
}

export interface WesternPlanet {
  name: string;
  /** Tropical longitude 0..360 */
  longitude: number;
  /** Sign name, tropical */
  sign: string;
  /** Degree within the sign (0..30) */
  degreeInSign: number;
  /** True when the planet is retrograde (negative speed) */
  retrograde: boolean;
  /** Speed in deg/day */
  speed: number;
  /** House number the planet occupies (1..12) */
  house: number;
}

export interface WesternHouse {
  houseNumber: number;
  cusp: number;
  sign: string;
  degreeInSign: number;
}

export type AspectType = 'conjunction' | 'sextile' | 'square' | 'trine' | 'opposition';

export interface WesternAspect {
  planet1: string;
  planet2: string;
  type: AspectType;
  /** Angular separation 0..180 */
  angle: number;
  /** How far outside the exact aspect the planets are */
  angleDiff: number;
  /** Max orb allowed for this aspect type (from config) */
  maxOrb: number;
  applying: boolean;
  separating: boolean;
}

export interface WesternChart {
  date: { year: number; month: number; day: number; hour: number; minute: number };
  julianDay: number;
  houseSystem: string;
  zodiacSystem: string;
  sunSign: string;
  moonSign: string;
  ascendantSign: string;
  planets: WesternPlanet[];
  houses: WesternHouse[];
  aspects: WesternAspect[];
}

const PLANET_ORDER: { idx: number; name: string }[] = [
  { idx: swe.SE_SUN, name: 'Sun' },
  { idx: swe.SE_MOON, name: 'Moon' },
  { idx: swe.SE_MARS, name: 'Mars' },
  { idx: swe.SE_MERCURY, name: 'Mercury' },
  { idx: swe.SE_JUPITER, name: 'Jupiter' },
  { idx: swe.SE_VENUS, name: 'Venus' },
  { idx: swe.SE_SATURN, name: 'Saturn' },
  { idx: swe.SE_URANUS, name: 'Uranus' },
  { idx: swe.SE_NEPTUNE, name: 'Neptune' },
  { idx: swe.SE_PLUTO, name: 'Pluto' },
];

const SIGN_NAMES = [
  'Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo',
  'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces',
];

const ASPECT_ANGLES: Record<AspectType, number> = {
  conjunction: 0,
  sextile: 60,
  square: 90,
  trine: 120,
  opposition: 180,
};

@Injectable()
export class WesternService {
  private readonly flg = swe.SEFLG_SWIEPH | swe.SEFLG_SPEED;

  /** Swiss Ephemeris sidereal mode bits, keyed by the configured ayanamsa. */
  private readonly SIDEREAL_MODES: Record<string, number> = {
    Lahiri: 0,
    Raman: 1,
    Fagan: 3,
    Kochi: 11,
  };

  constructor(private readonly config: AstrologyConfigService) {
    try {
      swe.swe_set_ephe_path('');
    } catch {
      // bundled ephemeris data is used
    }
  }

  /**
   * Ayanamsa to subtract for the configured zodiac system: 0 for Tropical,
   * the configured ayanamsa's value for Sidereal ('None' subtracts nothing).
   */
  private siderealOffset(jd: number): number {
    const zodiac = this.config.get('zodiacSystem');
    if (zodiac !== 'Sidereal') return 0;
    const ayanamsa = this.config.get('ayanamsa');
    if (ayanamsa === 'None') return 0;
    const mode = this.SIDEREAL_MODES[ayanamsa];
    if (mode === undefined) return 0;
    try {
      (swe.swe_set_sid_mode as (m: number, t0: number) => void)(mode, 0);
    } catch {
      return 0;
    }
    return swe.swe_get_ayanamsa_ut(jd);
  }

  computeWesternChart(input: WesternChartInput, geoOverride?: GeoPosition): WesternChart {
    const hour = input.hour ?? 12;
    const minute = input.minute ?? 0;
    const geo = geoOverride ?? input.geo ?? this.config.get('defaultGeo');
    const jd = swe.swe_julday(input.year, input.month, input.day, hour + minute / 60, swe.SE_GREG_CAL);

    // Sidereal zodiac subtracts the configured ayanamsa from every longitude;
    // Tropical keeps the computed (tropical) longitudes unchanged.
    const ayanOffset = this.siderealOffset(jd);

    const houseSystem = this.config.get('houseSystem');
    const houses = this.getHouses(jd, geo, houseSystem, ayanOffset);

    const planets: WesternPlanet[] = [];
    for (const p of PLANET_ORDER) {
      planets.push(this.getPlanet(jd, p.idx, houses, ayanOffset));
    }
    if (this.config.get('westernIncludeNodes')) {
      planets.push(this.getNode(jd, houses, false, ayanOffset));
      planets.push(this.getNode(jd, houses, true, ayanOffset));
    }

    const sun = planets.find(p => p.name === 'Sun')!;
    const moon = planets.find(p => p.name === 'Moon')!;
    const ascCusp = houses[0];

    return {
      date: { year: input.year, month: input.month, day: input.day, hour, minute },
      julianDay: jd,
      houseSystem,
      zodiacSystem: this.config.get('zodiacSystem'),
      sunSign: sun.sign,
      moonSign: moon.sign,
      ascendantSign: ascCusp.sign,
      planets,
      houses,
      aspects: this.getAspects(planets),
    };
  }

  private getHouses(jd: number, geo: GeoPosition, system: string, ayanOffset: number): WesternHouse[] {
    const result = swe.swe_houses_ex(jd, this.flg, geo.latitude, geo.longitude, system);
    if ('error' in result) throw new Error(result.error);
    const cusps = (result as { house: number[] }).house;
    return cusps.map((rawCusp, i) => {
      const cusp = (rawCusp - ayanOffset + 360) % 360;
      return {
        houseNumber: i + 1,
        cusp,
        sign: SIGN_NAMES[Math.floor(cusp / 30) % 12],
        degreeInSign: cusp % 30,
      };
    });
  }

  private getPlanet(jd: number, idx: number, houses: WesternHouse[], ayanOffset: number): WesternPlanet {
    const pos = swe.swe_calc_ut(jd, idx, this.flg) as {
      longitude: number;
      longitudeSpeed: number;
    };
    const name = PLANET_ORDER.find(p => p.idx === idx)?.name ?? 'Unknown';
    const lon = (pos.longitude - ayanOffset + 360) % 360;
    const signIdx = Math.floor(lon / 30) % 12;
    return {
      name,
      longitude: lon,
      sign: SIGN_NAMES[signIdx],
      degreeInSign: lon % 30,
      retrograde: pos.longitudeSpeed < 0,
      speed: pos.longitudeSpeed,
      house: this.houseOf(lon, houses),
    };
  }

  private getNode(jd: number, houses: WesternHouse[], isKetu: boolean, ayanOffset: number): WesternPlanet {
    const pos = swe.swe_calc_ut(jd, swe.SE_TRUE_NODE, this.flg) as { longitude: number };
    const tropical = isKetu ? (pos.longitude + 180) % 360 : pos.longitude;
    const lon = (tropical - ayanOffset + 360) % 360;
    const signIdx = Math.floor(lon / 30) % 12;
    return {
      name: isKetu ? 'Ketu' : 'Rahu',
      longitude: lon,
      sign: SIGN_NAMES[signIdx],
      degreeInSign: lon % 30,
      retrograde: true, // nodes are always retrograde
      speed: -0.05,
      house: this.houseOf(lon, houses),
    };
  }

  private houseOf(lon: number, houses: WesternHouse[]): number {
    // Placidus-style cusps are not monotonic; find the house whose cusp
    // contains the longitude by scanning forward from each cusp.
    let house = 1;
    for (let i = 0; i < 12; i++) {
      const start = houses[i].cusp;
      const end = houses[(i + 1) % 12].cusp;
      if (this.contains(lon, start, end)) {
        house = i + 1;
        break;
      }
    }
    return house;
  }

  private contains(lon: number, start: number, end: number): boolean {
    const norm = (x: number) => (x % 360 + 360) % 360;
    const s = norm(start);
    const e = norm(end);
    const l = norm(lon);
    if (s <= e) return l >= s && l < e;
    return l >= s || l < e; // wraps through 0
  }

  getAspects(planets: WesternPlanet[]): WesternAspect[] {
    const orbs = this.config.get('westernAspectOrbs');
    const aspects: WesternAspect[] = [];
    for (let i = 0; i < planets.length; i++) {
      for (let j = i + 1; j < planets.length; j++) {
        const a = planets[i];
        const b = planets[j];
        let angle = Math.abs(a.longitude - b.longitude) % 360;
        if (angle > 180) angle = 360 - angle;

        for (const type of Object.keys(ASPECT_ANGLES) as AspectType[]) {
          const exact = ASPECT_ANGLES[type];
          const diff = Math.abs(angle - exact);
          const maxOrb = orbs[type];
          if (diff <= maxOrb) {
            aspects.push({
              planet1: a.name,
              planet2: b.name,
              type,
              angle,
              angleDiff: diff,
              maxOrb,
              // relative speed decides applying vs separating
              applying: this.isApplying(a, b, exact, angle),
              separating: !this.isApplying(a, b, exact, angle),
            });
            break;
          }
        }
      }
    }
    return aspects.sort((x, y) => x.angleDiff - y.angleDiff);
  }

  private isApplying(a: WesternPlanet, b: WesternPlanet, exact: number, angle: number): boolean {
    // A planet applies when its motion decreases the separation to the exact aspect.
    const rel = (a.speed - b.speed) * Math.sign(1); // simplified: faster body closes the gap
    const closing = rel > 0 ? (angle > exact ? angle - exact : exact - angle) : exact - angle;
    // When angle > exact and the pair is converging (speeds closing the gap), it applies.
    if (angle > exact) return rel > 0 || Math.abs(a.speed) > Math.abs(b.speed);
    return rel < 0 || Math.abs(a.speed) < Math.abs(b.speed);
  }
}