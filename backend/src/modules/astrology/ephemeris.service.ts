import { Injectable, Logger } from '@nestjs/common';
import * as swe from 'swisseph';
import { AstrologyConfigService } from './astrology-config.service';

// ── Type definitions ──────────────────────────────────────────────────────────

export interface GeoPosition {
  latitude: number;  // decimal, north positive
  longitude: number; // decimal, east positive
}

export interface PlanetPosition {
  /** Swiss Ephemeris planet constant (0 = Sun, 1 = Moon, ...) */
  planetIndex: number;
  name: string;
  /** Tropical longitude in degrees (0..360) */
  longitude: number;
  /** Latitude in degrees (celestial) */
  latitude: number;
  /** Distance in AU */
  distance: number;
  /** Speed in deg/day (negative = retrograde) */
  speed: number;
  /** Sidereal longitude (Ayanamsa-subtracted) for Vedic use */
  siderealLongitude: number;
  /** Indian name (Sanskrit) */
  indianName: string;
}

export interface AscendantData {
  /** Tropical Ascendant longitude (0..360) */
  ascendant: number;
  /** Sidereal Ascendant */
  siderealAscendant: number;
  /** Midheaven (MC) tropical longitude */
  mc: number;
  /** Sidereal MC */
  siderealMc: number;
  /** Ayanamsa value used */
  ayanamsa: number;
}

export interface ChartHouse {
  houseNumber: number;
  /** Cusp longitude (tropical) */
  cusp: number;
  /** Cusp longitude (sidereal) */
  cuspSidereal: number;
}

export interface EphemerisResult {
  julianDay: number;
  ayanamsa: number;
  sunSign: string;
  moonSign: string;
  ascendantSign: string;
  planets: PlanetPosition[];
  ascendant: AscendantData;
  houses: ChartHouse[];
}

/** Vedic planet constants mapped to Swiss Ephemeris indices. */
export const VEDIC_PLANETS: { idx: number; name: string; indianName: string }[] = [
  { idx: swe.SE_SUN,     name: 'Sun',       indianName: 'Surya'   },
  { idx: swe.SE_MOON,    name: 'Moon',      indianName: 'Chandra' },
  { idx: swe.SE_MARS,    name: 'Mars',      indianName: 'Mangala' },
  { idx: swe.SE_MERCURY, name: 'Mercury',   indianName: 'Budha'   },
  { idx: swe.SE_JUPITER, name: 'Jupiter',   indianName: 'Guru'    },
  { idx: swe.SE_VENUS,   name: 'Venus',     indianName: 'Shukra'  },
  { idx: swe.SE_SATURN,  name: 'Saturn',    indianName: 'Shani'   },
  { idx: swe.SE_URANUS,  name: 'Uranus',    indianName: 'Indra'   },
  { idx: swe.SE_NEPTUNE, name: 'Neptune',   indianName: 'Varuna'  },
  { idx: swe.SE_PLUTO,   name: 'Pluto',     indianName: 'Yama'    },
];

/** True Rahu (Mean Node) and Ketu (computed 180 away). */
export const VEDIC_NODES: { idx: number; name: string; indianName: string }[] = [
  { idx: swe.SE_TRUE_NODE, name: 'Rahu',  indianName: 'Rahu'  },
  { idx: -1,            name: 'Ketu',  indianName: 'Ketu'  }, // 180° from Rahu
];

export const ZODIAC_SIGNS = [
  'Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo',
  'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces',
] as const;

export const VEDIC_SIGNS = [
  'Mesha', 'Vrishabha', 'Mithuna', 'Karka', 'Simha', 'Kanya',
  'Tula', 'Vrishchika', 'Dhanu', 'Makara', 'Kumbha', 'Meena',
] as const;

/**
 * Constellation zodiac labels (modern IAU constellation the tropical sign
 * sector covers). Used when zodiacSystem = 'Constellation'.
 */
export const CONSTELLATION_SIGNS = [
  'Aries Constellation', 'Taurus Constellation', 'Gemini Constellation', 'Cancer Constellation',
  'Leo Constellation', 'Virgo Constellation', 'Libra Constellation', 'Scorpio Constellation',
  'Sagittarius Constellation', 'Capricorn Constellation', 'Aquarius Constellation', 'Pisces Constellation',
] as const;

/**
 * Swiss Ephemeris sidereal-mode bit flags. The SE_SID* constants are not
 * exposed by the swisseph JS binding (all undefined), so the numeric bits are
 * used directly. 0 = tropical / default Lahiri.
 */
const SIDEREAL_MODES: Record<string, number> = {
  Lahiri: 0, // default sidereal mode (Lahiri/Chitrapaksha)
  Raman: 1,
  Fagan: 3,
  // 'Kochi' maps to the Krishna mode; the binding has no dedicated Kochi mode.
  Kochi: 11,
  None: 0, // 'None' means tropical: handled by a 0 ayanamsa, not a sidereal mode
};

export const NAKSHATRAS: { name: string; lord: string; padaDegrees: number }[] = [
  { name: 'Ashwini',     lord: 'Ketu',    padaDegrees: 0       },
  { name: 'Bharani',     lord: 'Venus',   padaDegrees: 13.333  },
  { name: 'Krittika',    lord: 'Sun',     padaDegrees: 26.666  },
  { name: 'Rohini',      lord: 'Moon',    padaDegrees: 40      },
  { name: 'Mrigashira',  lord: 'Mars',    padaDegrees: 53.333  },
  { name: 'Ardra',       lord: 'Rahu',    padaDegrees: 66.666  },
  { name: 'Punarvasu',   lord: 'Jupiter', padaDegrees: 80      },
  { name: 'Pushya',      lord: 'Saturn',  padaDegrees: 93.333  },
  { name: 'Ashlesha',    lord: 'Mercury', padaDegrees: 106.666 },
  { name: 'Magha',       lord: 'Ketu',    padaDegrees: 120     },
  { name: 'Purva Phalguni', lord: 'Venus',    padaDegrees: 133.333 },
  { name: 'Uttara Phalguni', lord: 'Sun',     padaDegrees: 146.666 },
  { name: 'Hasta',       lord: 'Moon',    padaDegrees: 160     },
  { name: 'Chitra',      lord: 'Mars',    padaDegrees: 173.333 },
  { name: 'Swati',       lord: 'Rahu',    padaDegrees: 186.666 },
  { name: 'Vishakha',    lord: 'Jupiter', padaDegrees: 200     },
  { name: 'Anuradha',    lord: 'Saturn',  padaDegrees: 213.333 },
  { name: 'Jyeshtha',    lord: 'Mercury', padaDegrees: 226.666 },
  { name: 'Mula',        lord: 'Ketu',    padaDegrees: 240     },
  { name: 'Purva Ashadha', lord: 'Venus',    padaDegrees: 253.333 },
  { name: 'Uttara Ashadha', lord: 'Sun',     padaDegrees: 266.666 },
  { name: 'Shravana',    lord: 'Moon',    padaDegrees: 280     },
  { name: 'Dhanishta',   lord: 'Mars',    padaDegrees: 293.333 },
  { name: 'Shatabhisha', lord: 'Rahu',    padaDegrees: 306.666 },
  { name: 'Purva Bhadrapada', lord: 'Jupiter', padaDegrees: 320 },
  { name: 'Uttara Bhadrapada', lord: 'Saturn',  padaDegrees: 333.333 },
  { name: 'Revati',      lord: 'Mercury', padaDegrees: 346.666 },
];

export interface NakshatraInfo {
  name: string;
  pada: number; // 1..4
  lord: string;
  /** Degree within the nakshatra (0..13.333) */
  progressDeg: number;
}

export interface DashaPeriod {
  planet: string;
  lord: string;
  /** Total mahadasha years */
  totalYears: number;
  startDate: Date;
  endDate: Date;
}

@Injectable()
export class EphemerisService {
  private readonly logger = new Logger(EphemerisService.name);
  private readonly flg = swe.SEFLG_SWIEPH | swe.SEFLG_SPEED;

  constructor(private readonly config: AstrologyConfigService) {
    try {
      swe.swe_set_ephe_path('');
      this.logger.log('Swiss Ephemeris initialised');
    } catch (e) {
      this.logger.warn('Could not set ephemeris path, using default bundled data');
    }
  }

  // ── Julday helpers ──────────────────────────────────────────────────────────

  toJulianDay(year: number, month: number, day: number, hour: number = 12): number {
    // Swiss Ephemeris uses Gregorian calendar after 1582
    return swe.swe_julday(year, month, day, hour, swe.SE_GREG_CAL);
  }

  fromJulianDay(jd: number): Date {
    const r = swe.swe_revjul(jd, swe.SE_GREG_CAL);
    return new Date(r.year, r.month - 1, r.day, Math.floor(r.hour), (r.hour % 1) * 60);
  }

  // ── Ayanamsa (configurable) ─────────────────────────────────────────────────

  /**
   * Apply the configured sidereal mode to the ephemeris library. 'None' keeps
   * tropical (treat as 0). Returns the mode bit used.
   */
  private setSiderealMode(): number {
    const mode = SIDEREAL_MODES[this.config.get('ayanamsa')] ?? 0;
    try {
      (swe.swe_set_sid_mode as (m: number, t0: number) => void)(mode, 0);
    } catch {
      // Older binding without sidereal support: stay tropical.
    }
    return mode;
  }

  getAyanamsa(jd: number): number {
    if (this.config.get('ayanamsa') === 'None') return 0;
    return swe.swe_get_ayanamsa_ut(jd);
  }

  toSidereal(tropicalLong: number, ayanamsa: number): number {
    return (tropicalLong - ayanamsa + 360) % 360;
  }

  // ── Planet position ─────────────────────────────────────────────────────────

  getPlanetPosition(jd: number, planetIdx: number, ayanamsa: number): PlanetPosition {
    // Use swe_sun (0) -> swe_calc_ut
    const pos = swe.swe_calc_ut(jd, planetIdx, this.flg) as { longitude: number; latitude: number; distance: number; longitudeSpeed: number };
    const tropicalLong = pos.longitude;
    return {
      planetIndex: planetIdx,
      name: VEDIC_PLANETS.find(p => p.idx === planetIdx)?.name ?? 'Unknown',
      longitude: tropicalLong,
      latitude: pos.latitude,
      distance: pos.distance,
      speed: pos.longitudeSpeed,
      siderealLongitude: this.toSidereal(tropicalLong, ayanamsa),
      indianName: VEDIC_PLANETS.find(p => p.idx === planetIdx)?.indianName ?? 'Unknown',
    };
  }

  getNodePosition(jd: number, ayanamsa: number, isKetu: boolean = false): PlanetPosition {
    const pos = swe.swe_calc_ut(jd, swe.SE_TRUE_NODE, this.flg) as { longitude: number; longitudeSpeed: number };
    const lon = isKetu ? (pos.longitude + 180) % 360 : pos.longitude;
    return {
      planetIndex: isKetu ? -1 : swe.SE_TRUE_NODE,
      name: isKetu ? 'Ketu' : 'Rahu',
      longitude: lon,
      latitude: 0,
      distance: 0,
      speed: pos.longitudeSpeed,
      siderealLongitude: this.toSidereal(lon, ayanamsa),
      indianName: isKetu ? 'Ketu' : 'Rahu',
    };
  }

  // ── Ascendant & Houses ──────────────────────────────────────────────────────

  /** Configured Swiss Ephemeris house-system flag. */
  private houseFlag(): string {
    return this.config.get('houseSystem');
  }

  getAscendant(jd: number, geo: GeoPosition, ayanamsa: number): AscendantData {
    // Use the configured house system (default Placidus).
    const result = swe.swe_houses_ex(jd, this.flg, geo.latitude, geo.longitude, this.houseFlag());
    if ('error' in result) throw new Error(result.error);
    const houses = result as { house: number[]; ascendant: number; mc: number };
    const asc = houses.house[0]; // 1st house cusp = Ascendant
    const mc = houses.house[9]; // 10th house cusp = MC
    return {
      ascendant: asc,
      mc,
      ayanamsa,
      siderealAscendant: this.toSidereal(asc, ayanamsa),
      siderealMc: this.toSidereal(mc, ayanamsa),
    };
  }

  getHouses(jd: number, geo: GeoPosition, ayanamsa: number): ChartHouse[] {
    const result = swe.swe_houses_ex(jd, this.flg, geo.latitude, geo.longitude, this.houseFlag());
    if ('error' in result) throw new Error(result.error);
    const houses = result as { house: number[] };
    return houses.house.map((cusp, i) => ({
      houseNumber: i + 1,
      cusp,
      cuspSidereal: this.toSidereal(cusp, ayanamsa),
    }));
  }

  // ── Signs, Nakshatras ─────────────────────────────────────────────────────

  getSignIndex(longitude: number): number {
    return Math.floor(longitude / 30) % 12;
  }

  getSignName(longitude: number, vedic = true): string {
    const idx = this.getSignIndex(longitude);
    if (vedic) return VEDIC_SIGNS[idx];
    return this.config.get('zodiacSystem') === 'Constellation'
      ? CONSTELLATION_SIGNS[idx]
      : ZODIAC_SIGNS[idx];
  }

  getNakshatra(siderealLongitude: number): NakshatraInfo {
    const deg = siderealLongitude % 360;
    const idx = Math.floor(deg / 13.3333333);
    const n = NAKSHATRAS[Math.min(idx, 26)];
    const start = n.padaDegrees;
    const progressDeg = deg - start;
    const pada = Math.min(Math.floor(progressDeg / (13.3333333 / 4)) + 1, 4);
    return { name: n.name, pada, lord: n.lord, progressDeg };
  }

  // ── Full ephemeris ──────────────────────────────────────────────────────────

  computeFullEphemeris(
    year: number, month: number, day: number,
    hour: number = 12, minute: number = 0,
    geo?: GeoPosition,
  ): EphemerisResult {
    // Default geo comes from the configuration (India centre by default).
    const position: GeoPosition = geo ?? this.config.get('defaultGeo');
    const decHour = hour + minute / 60;
    const jd = this.toJulianDay(year, month, day, decHour);
    this.setSiderealMode();
    const ayanamsa = this.getAyanamsa(jd);

    const planets: PlanetPosition[] = [];
    for (const p of VEDIC_PLANETS) {
      planets.push(this.getPlanetPosition(jd, p.idx, ayanamsa));
    }
    planets.push(this.getNodePosition(jd, ayanamsa, false));
    planets.push(this.getNodePosition(jd, ayanamsa, true));

    const asc = this.getAscendant(jd, position, ayanamsa);
    const houses = this.getHouses(jd, position, ayanamsa);

    const sunSl = planets[0].siderealLongitude;
    const moonSl = planets[1].siderealLongitude;

    return {
      julianDay: jd,
      ayanamsa,
      sunSign: this.getSignName(sunSl, true),
      moonSign: this.getSignName(moonSl, true),
      ascendantSign: this.getSignName(asc.siderealAscendant, true),
      planets,
      ascendant: asc,
      houses,
    };
  }
}