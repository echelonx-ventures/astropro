import { Injectable } from '@nestjs/common';
import * as swe from 'swisseph';
import { AstrologyConfigService } from './astrology-config.service';
import { anglesAt, ayanamsaAt, GeoPosition, julianDay, nodeOf, positionOf, turn } from './sky';

export type { GeoPosition } from './sky';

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

export const PLANETS: { idx: number; name: string; indianName: string }[] = [
  { idx: swe.SE_SUN, name: 'Sun', indianName: 'Surya' },
  { idx: swe.SE_MOON, name: 'Moon', indianName: 'Chandra' },
  { idx: swe.SE_MARS, name: 'Mars', indianName: 'Mangala' },
  { idx: swe.SE_MERCURY, name: 'Mercury', indianName: 'Budha' },
  { idx: swe.SE_JUPITER, name: 'Jupiter', indianName: 'Guru' },
  { idx: swe.SE_VENUS, name: 'Venus', indianName: 'Shukra' },
  { idx: swe.SE_SATURN, name: 'Saturn', indianName: 'Shani' },
  { idx: swe.SE_URANUS, name: 'Uranus', indianName: 'Indra' },
  { idx: swe.SE_NEPTUNE, name: 'Neptune', indianName: 'Varuna' },
  { idx: swe.SE_PLUTO, name: 'Pluto', indianName: 'Yama' },
];

export const ZODIAC_SIGNS = [
  'Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo',
  'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces',
] as const;

export const VEDIC_SIGNS = [
  'Mesha', 'Vrishabha', 'Mithuna', 'Karka', 'Simha', 'Kanya',
  'Tula', 'Vrishchika', 'Dhanu', 'Makara', 'Kumbha', 'Meena',
] as const;

const NAKSHATRA_NAMES = [
  'Ashwini', 'Bharani', 'Krittika', 'Rohini', 'Mrigashira', 'Ardra', 'Punarvasu', 'Pushya', 'Ashlesha',
  'Magha', 'Purva Phalguni', 'Uttara Phalguni', 'Hasta', 'Chitra', 'Swati', 'Vishakha', 'Anuradha', 'Jyeshtha',
  'Mula', 'Purva Ashadha', 'Uttara Ashadha', 'Shravana', 'Dhanishta', 'Shatabhisha', 'Purva Bhadrapada', 'Uttara Bhadrapada', 'Revati',
];

/** The planets that rule the nakshatras, three times over. Their periods follow each other in this order too. */
export const DASHA_ORDER = ['Ketu', 'Venus', 'Sun', 'Moon', 'Mars', 'Rahu', 'Jupiter', 'Saturn', 'Mercury'];

export const NAKSHATRAS = NAKSHATRA_NAMES.map((name, index) => ({ name, lord: DASHA_ORDER[index % 9] }));
export const NAKSHATRA_DEGREES = 360 / 27;

export interface NakshatraInfo {
  /** 0 is Ashwini */
  index: number;
  name: string;
  pada: number; // 1..4
  lord: string;
  /** Degree within the nakshatra (0..13.333) */
  progressDeg: number;
}

/** Positions for the engines, with the settings of this platform. */
@Injectable()
export class EphemerisService {
  constructor(private readonly config: AstrologyConfigService) {}

  getAyanamsa(jd: number): number {
    return ayanamsaAt(jd, this.config.get('ayanamsa'));
  }

  /** Longitude in the Indian zodiac. */
  siderealLongitude(jd: number, planet: number): number {
    return turn(positionOf(jd, planet).longitude - this.getAyanamsa(jd));
  }

  getSignIndex(longitude: number): number {
    return Math.floor(turn(longitude) / 30) % 12;
  }

  getSignName(longitude: number): string {
    return VEDIC_SIGNS[this.getSignIndex(longitude)];
  }

  getNakshatra(siderealLongitude: number): NakshatraInfo {
    const place = turn(siderealLongitude) / NAKSHATRA_DEGREES;
    const index = Math.min(Math.floor(place), 26);
    const part = place - index;
    return { index, ...NAKSHATRAS[index], pada: Math.min(Math.floor(part * 4), 3) + 1, progressDeg: part * NAKSHATRA_DEGREES };
  }

  /** The sky at one moment, seen from one place. */
  positionsAt(at: Date, geo: GeoPosition): EphemerisResult {
    const jd = julianDay(at);
    const ayanamsa = this.getAyanamsa(jd);
    const sidereal = (longitude: number) => turn(longitude - ayanamsa);

    const planets: PlanetPosition[] = PLANETS.map(({ idx, name, indianName }) => {
      const { longitude, latitude, distance, longitudeSpeed } = positionOf(jd, idx);
      return { planetIndex: idx, name, indianName, longitude, latitude, distance, speed: longitudeSpeed, siderealLongitude: sidereal(longitude) };
    });
    const node = positionOf(jd, nodeOf(this.config.get('lunarNode')));
    for (const name of ['Rahu', 'Ketu']) {
      // Ketu is always opposite.
      const longitude = name === 'Rahu' ? node.longitude : turn(node.longitude + 180);
      planets.push({ planetIndex: -1, name, indianName: name, longitude, latitude: 0, distance: 0, speed: node.longitudeSpeed, siderealLongitude: sidereal(longitude) });
    }

    const { cusps, ascendant, mc } = anglesAt(jd, geo, this.config.get('houseSystem'));
    return {
      julianDay: jd,
      ayanamsa,
      sunSign: this.getSignName(planets[0].siderealLongitude),
      moonSign: this.getSignName(planets[1].siderealLongitude),
      ascendantSign: this.getSignName(sidereal(ascendant)),
      planets,
      ascendant: { ascendant, siderealAscendant: sidereal(ascendant), mc, siderealMc: sidereal(mc), ayanamsa },
      houses: cusps.map((cusp, index) => ({ houseNumber: index + 1, cusp, cuspSidereal: sidereal(cusp) })),
    };
  }
}
