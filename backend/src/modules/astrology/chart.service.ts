import { Injectable } from '@nestjs/common';
import { BirthDto, momentOf } from './birth';
import { SHODASHAVARGA, Varga, vargaSign } from './divisional';
import { DASHA_ORDER, EphemerisService, NAKSHATRA_DEGREES, PlanetPosition } from './ephemeris.service';
import { DEGREES, turn } from './sky';
import { houseFrom, relationOf, SIGN_LORDS, SIGNS } from './tables';

export type { NatalChartInput } from './birth';

// ── Types ────────────────────────────────────────────────────────────────────

export interface ChartPlanet {
  name: string;
  indianName: string;
  siderealLongitude: number;
  sign: string;
  /** Degree within the sign (0..30) */
  degreeInSign: number;
  /** 1..12: whole signs, counted from the ascendant, or from the Moon if the time of birth is unknown */
  house: number;
  retrograde: boolean;
  isCombust: boolean; // within orb of Sun
  isExalted: boolean;
  isDebilitated: boolean;
  nakshatra: string;
  pada: number;
}

export interface PlanetAspect {
  from: string; // planet name
  to: string;   // planet name
  /** Every planet looks at the seventh house; Mars, Jupiter and Saturn also have two special ones */
  type: 'full' | 'special';
  /** Degrees away from the exact aspect */
  orb: number;
}

export interface PlanetStrength {
  name: string;
  dignity: 'exalted' | 'own' | 'friend' | 'neutral' | 'enemy' | 'debilitated';
  directionalStrength: number; // 0-100
  retrogradePenalty: number; // -20 if retrograde
  combustionPenalty: number; // -30 if combust
  totalScore: number; // 0-100
}

export interface DivisionalChart {
  chartType: string; // D1, D2, D3... D60 (Shodashvarga)
  /** 12 houses -> planet names that fall in each */
  houses: Record<number, string[]>;
  ascendantSign: string;
  planets: { name: string; sign: string; house: number }[];
}

export interface VimshottariDasha {
  periods: {
    mahadasha: string;
    antardasha: string;
    startDate: Date;
    endDate: Date;
  }[];
  /** Null before birth */
  currentMahadasha: string | null;
  currentAntardasha: string | null;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
}

export interface Yoga {
  name: string;
  type: 'Raja' | 'Dhana' | 'Others';
  description: string;
  strength: number; // 0-100
  planets: string[]; // planets involved
}

export interface BirthChartResult {
  input: BirthDto;
  birth: {
    /** The moment in UTC that was calculated with */
    utc: Date;
    /** How far the clocks there were ahead of UTC on that day, in minutes */
    offsetMinutes: number;
    isTimeKnown: boolean;
    /** The clocks were set back, so this time came twice; the first one is used */
    isAmbiguous: boolean;
  };
  ayanamsa: number;
  julianDay: number;
  /** Null if the time of birth is unknown */
  ascendantSign: string | null;
  /** Longitude in the Indian zodiac */
  ascendant: number | null;
  sunSign: string;
  moonSign: string;
  /** The Moon changed its sign or nakshatra on that day, and the time is unknown */
  isMoonSignUncertain: boolean;
  isMoonNakshatraUncertain: boolean;
  moonNakshatra: string;
  moonNakshatraLord: string;
  moonPada: number;
  planets: ChartPlanet[];
  aspects: PlanetAspect[];
  strengths: PlanetStrength[];
  divisionalCharts: DivisionalChart[];
  /** Null if the time of birth is unknown: a few hours move the dates by years */
  vimshottariDasha: VimshottariDasha | null;
  yogas: Yoga[];
}

/** Where each planet is exalted, as a longitude. Opposite it is debilitated. */
const EXALTATION: Record<string, number> = { Sun: 10, Moon: 33, Mars: 298, Mercury: 165, Jupiter: 95, Venus: 357, Saturn: 200 };

/** Closer to the Sun than this, a planet can't be seen (Surya Siddhanta). The second value is for retrograde motion. */
const COMBUSTION: Record<string, [number, number]> = { Moon: [12, 12], Mars: [17, 17], Mercury: [14, 12], Jupiter: [11, 11], Venus: [10, 8], Saturn: [15, 15] };

/** The seven that have a dignity and look at other houses. */
const CLASSICAL = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn'];
/** With Rahu and Ketu: the nine of Indian astrology. */
const GRAHAS = [...CLASSICAL, 'Rahu', 'Ketu'];

const SPECIAL_ASPECTS: Record<string, number[]> = { Mars: [4, 8], Jupiter: [5, 9], Saturn: [3, 10] };
const aspectsOf = (planet: string) => [7, ...(SPECIAL_ASPECTS[planet] ?? [])];

const DASHA_YEARS: Record<string, number> = { Ketu: 7, Venus: 20, Sun: 6, Moon: 10, Mars: 7, Rahu: 18, Jupiter: 16, Saturn: 19, Mercury: 17 };
const DASHA_CYCLE = 120;
const YEAR = 365.25 * 86_400_000;

const KENDRA = [1, 4, 7, 10];
const TRIKONA = [1, 5, 9];
const DUSTHANA = [6, 8, 12];
const BENEFICS = ['Jupiter', 'Venus', 'Mercury'];
const MALEFICS = ['Sun', 'Mars', 'Saturn', 'Rahu', 'Ketu'];

const signOf = (longitude: number) => Math.floor(longitude / 30) % 12;

@Injectable()
export class ChartService {
  constructor(private readonly ephemeris: EphemerisService) {}

  computeBirthChart(input: BirthDto): BirthChartResult {
    const { at, ...clock } = momentOf(input);
    const sky = this.ephemeris.positionsAt(at, input);
    const moon = sky.planets.find((planet) => planet.name === 'Moon')!.siderealLongitude;
    const ascendant = clock.isTimeKnown ? sky.ascendant.siderealAscendant : null;
    // Without a time of birth nobody knows the ascendant. Counting from the Moon is the custom then.
    const planets = this.buildPlanets(sky.planets, signOf(ascendant ?? moon));
    const nakshatra = this.ephemeris.getNakshatra(moon);

    // The given time is noon in that case, so twelve hours either way are the whole day.
    const moonThen = (hours: number) => {
      const jd = sky.julianDay + hours / 24;
      const longitude = this.ephemeris.siderealLongitude(jd, 1);
      return { sign: signOf(longitude), nakshatra: this.ephemeris.getNakshatra(longitude).index };
    };
    const [morning, evening] = clock.isTimeKnown ? [null, null] : [moonThen(-12), moonThen(12)];

    return {
      input,
      birth: { utc: at, ...clock },
      ayanamsa: sky.ayanamsa,
      julianDay: sky.julianDay,
      ascendantSign: ascendant === null ? null : sky.ascendantSign,
      ascendant,
      sunSign: sky.sunSign,
      moonSign: sky.moonSign,
      isMoonSignUncertain: morning?.sign !== evening?.sign,
      isMoonNakshatraUncertain: morning?.nakshatra !== evening?.nakshatra,
      moonNakshatra: nakshatra.name,
      moonNakshatraLord: nakshatra.lord,
      moonPada: nakshatra.pada,
      planets,
      aspects: this.computeAspects(planets),
      strengths: this.computeStrengths(planets),
      divisionalCharts: ascendant === null ? [] : SHODASHAVARGA.map((varga) => this.divisionalChart(planets, ascendant, varga)),
      vimshottariDasha: clock.isTimeKnown ? this.vimshottari(moon, at) : null,
      yogas: this.detectYogas(planets, ascendant === null ? null : signOf(ascendant)),
    };
  }

  private buildPlanets(positions: PlanetPosition[], firstSign: number): ChartPlanet[] {
    const sun = positions.find((planet) => planet.name === 'Sun')!.siderealLongitude;
    return positions.map(({ name, indianName, siderealLongitude, speed }) => {
      const sign = signOf(siderealLongitude);
      const retrograde = speed < 0;
      const fromSun = Math.min(turn(siderealLongitude - sun), turn(sun - siderealLongitude));
      const exalted = name in EXALTATION ? signOf(EXALTATION[name]) : null;
      const nakshatra = this.ephemeris.getNakshatra(siderealLongitude);
      return {
        name,
        indianName,
        siderealLongitude,
        sign: SIGNS[sign],
        degreeInSign: siderealLongitude % 30,
        house: houseFrom(sign, firstSign),
        retrograde,
        isCombust: name in COMBUSTION && fromSun < COMBUSTION[name][retrograde ? 1 : 0],
        isExalted: sign === exalted,
        isDebilitated: exalted !== null && sign === (exalted + 6) % 12,
        nakshatra: nakshatra.name,
        pada: nakshatra.pada,
      };
    });
  }

  private divisionalChart(planets: ChartPlanet[], ascendant: number, varga: Varga): DivisionalChart {
    const first = vargaSign(ascendant, varga);
    const placed = planets
      .filter((planet) => GRAHAS.includes(planet.name))
      .map(({ name, siderealLongitude }) => {
        const sign = vargaSign(siderealLongitude, varga);
        return { name, sign: SIGNS[sign], house: houseFrom(sign, first) };
      });
    const houses: Record<number, string[]> = {};
    for (let house = 1; house <= 12; house++) houses[house] = placed.filter((planet) => planet.house === house).map((planet) => planet.name);
    return { chartType: varga, houses, ascendantSign: SIGNS[first], planets: placed };
  }

  /**
   * Vimshottari: the Moon's nakshatra says which planet's period somebody is born
   * into, and how far the Moon has come in it says how much of it is already over.
   */
  private vimshottari(moon: number, birth: Date): VimshottariDasha {
    const { index, progressDeg } = this.ephemeris.getNakshatra(moon);
    const now = Date.now();
    const lifetime = Math.max(birth.getTime() + DASHA_CYCLE * YEAR, now + YEAR);
    const periods: VimshottariDasha['periods'] = [];

    let start = birth.getTime() - (progressDeg / NAKSHATRA_DEGREES) * DASHA_YEARS[DASHA_ORDER[index % 9]] * YEAR;
    for (let main = index % 9; start < lifetime; main++) {
      const mahadasha = DASHA_ORDER[main % 9];
      for (let sub = 0; sub < 9; sub++) {
        const antardasha = DASHA_ORDER[(main + sub) % 9];
        const end = start + ((DASHA_YEARS[mahadasha] * DASHA_YEARS[antardasha]) / DASHA_CYCLE) * YEAR;
        if (end > birth.getTime()) {
          periods.push({ mahadasha, antardasha, startDate: new Date(Math.max(start, birth.getTime())), endDate: new Date(end) });
        }
        start = end;
      }
    }

    const current = periods.find((period) => period.startDate.getTime() <= now && now < period.endDate.getTime());
    return {
      periods,
      currentMahadasha: current?.mahadasha ?? null,
      currentAntardasha: current?.antardasha ?? null,
      currentPeriodStart: current?.startDate ?? null,
      currentPeriodEnd: current?.endDate ?? null,
    };
  }

  private computeAspects(planets: ChartPlanet[]): PlanetAspect[] {
    const grahas = planets.filter((planet) => GRAHAS.includes(planet.name));
    return grahas
      .filter((from) => CLASSICAL.includes(from.name))
      .flatMap((from) =>
        grahas.flatMap((to) => {
          const house = houseFrom(to.house - 1, from.house - 1);
          if (to === from || !aspectsOf(from.name).includes(house)) return [];
          const off = turn(to.siderealLongitude - from.siderealLongitude - (house - 1) * 30);
          return [{ from: from.name, to: to.name, type: house === 7 ? ('full' as const) : ('special' as const), orb: Math.min(off, DEGREES - off) }];
        }),
      );
  }

  private computeStrengths(planets: ChartPlanet[]): PlanetStrength[] {
    const points: Record<PlanetStrength['dignity'], number> = { exalted: 90, own: 80, friend: 70, neutral: 50, enemy: 30, debilitated: 20 };
    return planets
      .filter((planet) => CLASSICAL.includes(planet.name))
      .map(({ name, sign, isExalted, isDebilitated, retrograde, isCombust }) => {
        const lord = SIGN_LORDS[sign];
        const dignity = isExalted ? 'exalted' : isDebilitated ? 'debilitated' : lord === name ? 'own' : relationOf(name, lord);
        const directionalStrength = points[dignity];
        const retrogradePenalty = retrograde ? -20 : 0;
        const combustionPenalty = isCombust ? -30 : 0;
        const totalScore = Math.max(0, directionalStrength + retrogradePenalty + combustionPenalty);
        return { name, dignity, directionalStrength, retrogradePenalty, combustionPenalty, totalScore };
      });
  }

  /** `ascendant` is a sign, or null if the time of birth is unknown: then only those that need no houses. */
  private detectYogas(planets: ChartPlanet[], ascendant: number | null): Yoga[] {
    const yogas: Yoga[] = [];
    const get = (name: string) => planets.find((planet) => planet.name === name)!;
    /** In one sign, or opposite each other. */
    const areConnected = (a: string, b: string) => [1, 7].includes(houseFrom(get(a).house - 1, get(b).house - 1));
    const moon = get('Moon');
    const fromMoon = (planet: ChartPlanet) => houseFrom(planet.house - 1, moon.house - 1);

    if (KENDRA.includes(fromMoon(get('Jupiter')))) {
      yogas.push({ name: 'Gaja Kesari Yoga', type: 'Raja', description: 'Jupiter in kendra from Moon - wisdom, fame, authority', strength: 80, planets: ['Jupiter', 'Moon'] });
    }
    if (get('Sun').house === get('Mercury').house) {
      yogas.push({ name: 'Budha-Aditya Yoga', type: 'Others', description: 'Sun and Mercury in one sign - sharp intellect', strength: 70, planets: ['Sun', 'Mercury'] });
    }
    const nearMoon = planets.filter((planet) => ['Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn'].includes(planet.name) && [2, 12].includes(fromMoon(planet)));
    if (nearMoon.length === 0) {
      yogas.push({ name: 'Kemadruma Yoga', type: 'Others', description: 'No planet on either side of the Moon - standing on your own', strength: 40, planets: ['Moon'] });
    }
    for (const planet of planets.filter(({ isDebilitated }) => isDebilitated)) {
      const lord = SIGN_LORDS[planet.sign];
      const isInKendra = KENDRA.includes(fromMoon(get(lord))) || (ascendant !== null && KENDRA.includes(get(lord).house));
      if (isInKendra) {
        yogas.push({ name: 'Neecha Bhanga Raja Yoga', type: 'Raja', description: `Weakness of ${planet.name} cancelled by ${lord} in kendra`, strength: 75, planets: [planet.name, lord] });
      }
    }
    if (ascendant === null) return yogas;

    const lordOf = (house: number) => SIGN_LORDS[SIGNS[(ascendant + house - 1) % 12]];

    const raja = new Set<string>();
    for (const kendra of KENDRA) {
      for (const trikona of TRIKONA) {
        if (kendra === trikona) continue;
        const pair = [...new Set([lordOf(kendra), lordOf(trikona)])];
        const key = [...pair].sort().join();
        // The first house is both, so its lord alone does not count.
        if (raja.has(key) || (pair.length === 1 && (kendra === 1 || trikona === 1)) || !areConnected(pair[0], pair[pair.length - 1])) continue;
        raja.add(key);
        const description = pair.length === 1 ? `${pair[0]} rules houses ${kendra} and ${trikona} (yogakaraka)` : `Lords of houses ${kendra} (${pair[0]}) and ${trikona} (${pair[1]}) connected`;
        yogas.push({ name: 'Raja Yoga', type: 'Raja', description, strength: 85, planets: pair });
      }
    }
    for (const house of DUSTHANA) {
      const lord = lordOf(house);
      if (DUSTHANA.includes(get(lord).house)) {
        yogas.push({ name: 'Vipreet Raja Yoga', type: 'Raja', description: `Lord of house ${house} (${lord}) in house ${get(lord).house} - gain through difficulty`, strength: 65, planets: [lord] });
      }
    }
    const [second, eleventh] = [lordOf(2), lordOf(11)];
    if (areConnected(second, eleventh)) {
      yogas.push({ name: 'Dhana Yoga', type: 'Dhana', description: `Lords of house 2 (${second}) and 11 (${eleventh}) connected - wealth`, strength: 75, planets: [...new Set([second, eleventh])] });
    }
    const inTenth = planets.filter((planet) => planet.house === 10);
    if (inTenth.some(({ name }) => BENEFICS.includes(name)) && !inTenth.some(({ name }) => MALEFICS.includes(name))) {
      yogas.push({ name: 'Amala Yoga', type: 'Others', description: 'Only benefics in the 10th house - good reputation', strength: 75, planets: inTenth.map(({ name }) => name).filter((name) => BENEFICS.includes(name)) });
    }
    return yogas;
  }
}
