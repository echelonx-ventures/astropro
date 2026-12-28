import { Injectable } from '@nestjs/common';
import { AstrologyConfigService } from './astrology-config.service';
import { BirthDto, momentOf } from './birth';
import { PLANETS, ZODIAC_SIGNS } from './ephemeris.service';
import { anglesAt, ayanamsaAt, julianDay, nodeOf, positionOf, turn } from './sky';

/** The Western chart: tropical unless set otherwise, with the major aspects. */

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
  /** The house it is in (1..12), or null if the time of birth is unknown */
  house: number | null;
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
  date: { year: number; month: number; day: number; hour: number | null; minute: number | null };
  /** The moment in UTC that was calculated with */
  utc: Date;
  julianDay: number;
  houseSystem: string;
  /** The highest point of the Sun's path, or null */
  mc: number | null;
  zodiacSystem: string;
  sunSign: string;
  moonSign: string;
  /** Null if the time of birth is unknown, and then there are no houses either */
  ascendantSign: string | null;
  planets: WesternPlanet[];
  houses: WesternHouse[];
  aspects: WesternAspect[];
}

const ASPECT_ANGLES: Record<AspectType, number> = {
  conjunction: 0,
  sextile: 60,
  square: 90,
  trine: 120,
  opposition: 180,
};

const inSign = (longitude: number) => ({ sign: ZODIAC_SIGNS[Math.floor(longitude / 30) % 12], degreeInSign: longitude % 30 });

@Injectable()
export class WesternService {
  constructor(private readonly config: AstrologyConfigService) {}

  computeWesternChart(input: BirthDto): WesternChart {
    const { at, isTimeKnown } = momentOf(input);
    const jd = julianDay(at);
    const zodiacSystem = this.config.get('zodiacSystem');
    const houseSystem = this.config.get('houseSystem');
    const offset = zodiacSystem === 'Sidereal' ? ayanamsaAt(jd, this.config.get('ayanamsa')) : 0;

    const angles = isTimeKnown ? anglesAt(jd, input, houseSystem) : null;
    // Whole sign houses start with the sign, so they have to follow the zodiac that is used.
    const firstSign = angles && Math.floor(turn(angles.ascendant - offset) / 30) * 30;
    const houses: WesternHouse[] = (angles?.cusps ?? []).map((cusp, index) => {
      const longitude = houseSystem === 'W' ? turn(firstSign! + index * 30) : turn(cusp - offset);
      return { houseNumber: index + 1, cusp: longitude, ...inSign(longitude) };
    });

    const place = (name: string, tropical: number, speed: number): WesternPlanet => {
      const longitude = turn(tropical - offset);
      return { name, longitude, ...inSign(longitude), retrograde: speed < 0, speed, house: this.houseOf(longitude, houses) };
    };
    const planets = PLANETS.map(({ idx, name }) => {
      const { longitude, longitudeSpeed } = positionOf(jd, idx);
      return place(name, longitude, longitudeSpeed);
    });
    if (this.config.get('westernIncludeNodes')) {
      const node = positionOf(jd, nodeOf(this.config.get('lunarNode')));
      planets.push(place('Rahu', node.longitude, node.longitudeSpeed), place('Ketu', turn(node.longitude + 180), node.longitudeSpeed));
    }

    return {
      date: { year: input.year, month: input.month, day: input.day, hour: isTimeKnown ? input.hour! : null, minute: isTimeKnown ? (input.minute ?? 0) : null },
      utc: at,
      julianDay: jd,
      houseSystem,
      mc: angles && turn(angles.mc - offset),
      zodiacSystem,
      sunSign: planets[0].sign,
      moonSign: planets[1].sign,
      ascendantSign: angles && inSign(turn(angles.ascendant - offset)).sign,
      planets,
      houses,
      aspects: this.getAspects(planets),
    };
  }

  private houseOf(longitude: number, houses: WesternHouse[]): number | null {
    const index = houses.findIndex(({ cusp }, i) => turn(longitude - cusp) < turn(houses[(i + 1) % 12].cusp - cusp));
    return index === -1 ? null : index + 1;
  }

  getAspects(planets: WesternPlanet[]): WesternAspect[] {
    const orbs = this.config.get('westernAspectOrbs');
    const aspects: WesternAspect[] = [];
    planets.forEach((a, i) => {
      for (const b of planets.slice(i + 1)) {
        /** How far apart they are after so many days */
        const apart = (days: number) => {
          const gap = turn(a.longitude + a.speed * days - b.longitude - b.speed * days);
          return Math.min(gap, 360 - gap);
        };
        const angle = apart(0);
        for (const [type, exact] of Object.entries(ASPECT_ANGLES) as [AspectType, number][]) {
          const angleDiff = Math.abs(angle - exact);
          if (angleDiff > orbs[type]) continue;
          // Applying: it is about to become exact.
          const applying = Math.abs(apart(0.001) - exact) < angleDiff;
          aspects.push({ planet1: a.name, planet2: b.name, type, angle, angleDiff, maxOrb: orbs[type], applying, separating: !applying });
          break;
        }
      }
    });
    return aspects.sort((x, y) => x.angleDiff - y.angleDiff);
  }
}
