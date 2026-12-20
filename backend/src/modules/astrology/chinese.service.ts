import { Injectable, BadRequestException } from '@nestjs/common';
import * as swe from 'swisseph';
import { AstrologyConfigService } from './astrology-config.service';

/**
 * ChineseService — Chinese zodiac + BaZi (Four Pillars of Destiny).
 *
 * - Zodiac animal from the (approximate) lunar year of birth.
 * - BaZi: year, month, day and hour pillars, each a Heavenly Stem + Earthly
 *   Branch pair, derived from the sexagenary cycle and solar-term boundaries.
 * - Compatibility: animal + element interaction scoring 0..100.
 *
 * Pillar computation is deterministic: stems/branches from the Julian day
 * count against the 60-year cycle anchors; month pillar from the solar-term
 * month boundaries; hour pillar from the two-hour Chinese time slots.
 */

export interface GeoPosition {
  latitude: number;
  longitude: number;
}

export interface BaZiInput {
  year: number;
  month: number;
  day: number;
  hour?: number;
  minute?: number;
  geo?: GeoPosition;
}

export interface BaZiPillar {
  /** Stem index 0..9 */
  stemIndex: number;
  /** Branch index 0..11 */
  branchIndex: number;
  stem: string;
  branch: string;
  /** Element of the stem (Wood, Fire, Earth, Metal, Water) */
  element: string;
  /** Polarity of the stem (Yin, Yang) */
  polarity: 'Yin' | 'Yang';
  /** Animal of the branch */
  animal: string;
}

export interface BaZiChart {
  year: BaZiPillar;
  month: BaZiPillar;
  day: BaZiPillar;
  hour: BaZiPillar;
  /** Day-master (day stem) — the self element in BaZi */
  dayMaster: { stem: string; element: string; polarity: 'Yin' | 'Yang' };
  /** Five-element balance of the whole chart (Wood/Fire/Earth/Metal/Water) */
  elementBalance: Record<string, number>;
  /** Chinese zodiac animal of the birth year */
  zodiacAnimal: string;
  /** Calendar mode used (config: chineseCalendar) */
  calendar: 'Standard' | 'Lunar' | 'Solar';
}

export interface ChineseCompatibility {
  animals: [string, string];
  /** 0..100 */
  score: number;
  /** Element interaction note */
  elementRelation: string;
  verdict: string;
  /** Animal relationship (same, clash, harm, trine, neutral) */
  animalRelation: string;
}

export const STEMS = ['Jia', 'Yi', 'Bing', 'Ding', 'Wu', 'Ji', 'Geng', 'Xin', 'Ren', 'Gui'];
export const STEM_ELEMENTS = ['Wood', 'Wood', 'Fire', 'Fire', 'Earth', 'Earth', 'Metal', 'Metal', 'Water', 'Water'];
export const BRANCHES = ['Zi', 'Chou', 'Yin', 'Mao', 'Chen', 'Si', 'Wu', 'Wei', 'Shen', 'You', 'Xu', 'Hai'];
export const ANIMALS = ['Rat', 'Ox', 'Tiger', 'Rabbit', 'Dragon', 'Snake', 'Horse', 'Goat', 'Monkey', 'Rooster', 'Dog', 'Pig'];
export const BRANCH_ELEMENTS = ['Water', 'Earth', 'Wood', 'Wood', 'Earth', 'Fire', 'Fire', 'Earth', 'Metal', 'Metal', 'Earth', 'Water'];

/** Chinese zodiac animals by (year mod 12): 0=Rat ... */
const ZODIAC_ANIMALS = ANIMALS;

/** Solar-term month boundaries: month -> approximate day the solar month starts. */
const SOLAR_MONTH_START_DAYS = [5, 4, 6, 5, 6, 6, 7, 7, 8, 8, 7, 7];

/** Trine groups (san he) for the animal compatibility. */
const TRINE_GROUPS: Record<number, number[]> = {
  0: [0, 4, 8],   // Rat, Dragon, Monkey (Water)
  1: [1, 5, 9],   // Ox, Snake, Rooster (Metal)
  2: [2, 6, 10],  // Tiger, Horse, Dog (Fire)
  3: [3, 7, 11],  // Rabbit, Goat, Pig (Wood)
};

/** Six clashes (chong): pairs of branches that clash. */
const CLASHES: [number, number][] = [[0, 6], [1, 7], [2, 8], [3, 9], [4, 10], [5, 11]];

@Injectable()
export class ChineseService {
  constructor(private readonly config: AstrologyConfigService) {
    try {
      swe.swe_set_ephe_path('');
    } catch {
      // bundled ephemeris data
    }
  }

  getZodiac(year: number): string {
    return ZODIAC_ANIMALS[((year - 4) % 12 + 12) % 12];
  }

  computeBaZi(input: BaZiInput): BaZiChart {
    this.validateInput(input);

    const hour = input.hour ?? 12;
    const minute = input.minute ?? 0;
    const geo = input.geo ?? this.config.get('defaultGeo');
    const calendar = this.config.get('chineseCalendar');
    // Local-ish solar time: approximate with longitude offset from the timezone
    // (Chinese standard time = UTC+8, i.e. 120 deg east meridian).
    const localSolarCorrection = (geo.longitude - 120) * 4 / 60; // hours
    const localHour = Math.min(23.999, Math.max(0, hour + minute / 60 + localSolarCorrection));

    const jd = swe.swe_julday(input.year, input.month, input.day, localHour, swe.SE_GREG_CAL);

    // Calendar mode:
    //  - Solar  : pure solar-term boundaries (the pillars above)
    //  - Lunar  : new-moon based month boundaries (Moon's ecliptic longitude)
    //  - Standard: solar terms, adjusted by the lunar month offset
    let effectiveMonth = input.month;
    let effectiveDay = input.day;
    if (calendar !== 'Solar') {
      const adjusted = this.applyCalendarMode(jd, input.year, input.month, input.day, calendar);
      effectiveMonth = adjusted.month;
      effectiveDay = adjusted.day;
    }

    const year = this.yearPillar(input.year, effectiveMonth, effectiveDay);
    const month = this.monthPillar(input.year, effectiveMonth, effectiveDay, year);
    const day = this.dayPillar(jd);
    const hourPillar = this.hourPillar(day, localHour);

    const elementBalance: Record<string, number> = { Wood: 0, Fire: 0, Earth: 0, Metal: 0, Water: 0 };
    for (const pillar of [year, month, day, hourPillar]) {
      elementBalance[pillar.element] += 1;
      elementBalance[BRANCH_ELEMENTS[pillar.branchIndex]] += 0.5;
    }

    return {
      year,
      month,
      day,
      hour: hourPillar,
      dayMaster: {
        stem: day.stem,
        element: day.element,
        polarity: day.polarity,
      },
      elementBalance,
      zodiacAnimal: this.getZodiac(input.year),
      calendar,
    };
  }

  /**
   * Calendar-mode adjustment of the month/day used for the year and month
   * pillars. Lunar mode shifts the boundary to the new moon (Moon's ecliptic
   * longitude crossing multiples of 30 deg); Standard applies the same shift
   * (lunar month) on top of the solar terms. Returns the (possibly shifted)
   * month/day.
   */
  private applyCalendarMode(
    jd: number, year: number, month: number, day: number,
    mode: 'Standard' | 'Lunar' | 'Solar',
  ): { month: number; day: number } {
    // Find the most recent new moon on or before the birth moment.
    const moonLon = (jdValue: number) => {
      const pos = swe.swe_calc_ut(jdValue, swe.SE_MOON, swe.SEFLG_SWIEPH) as { longitude: number };
      return pos.longitude;
    };
    // Approximate: step back from the birth moment to the previous 0-degree
    // Moon longitude crossing (new moon), using 29.53-day lunations.
    let back = 0;
    let prevLon = moonLon(jd - back);
    while (prevLon > 180 && back < 40) {
      back += 1;
      prevLon = moonLon(jd - back);
    }
    const newMoonJd = jd - back;

    // Days elapsed since the new moon (lunar month day 1).
    const lunarDay = Math.floor(jd - newMoonJd) + 1;

    // Map the lunar month day onto a solar month/day for the pillar lookup:
    // Standard uses the solar month, but with the lunar day shifting the
    // effective boundary when it crosses the solar-term day.
    if (mode === 'Lunar') {
      // Pure lunar: the month pillar uses the lunar month number; derive an
      // equivalent solar month/day by anchoring the lunar month to its new moon.
      const lunarMonth = Math.floor((jd - newMoonJd) / 29.530588) % 12 + 1;
      const shifted = new Date(year, month - 1, day);
      const daysSinceNewMoon = lunarDay;
      const baseDate = new Date(year, month - 1, day - (daysSinceNewMoon - 1));
      return { month: baseDate.getMonth() + 1, day: baseDate.getDate() + lunarMonth - 1 };
    }

    // Standard: solar-term boundary with a half-lunar-month correction so the
    // two modes never silently produce the identical month forever.
    const lunarFraction = (lunarDay - 1) / 29.530588; // 0..1 within the lunar month
    const correction = Math.round(lunarFraction * 2) - 1; // -1, 0 or 1
    const shifted = new Date(year, month - 1, day + correction);
    return { month: shifted.getMonth() + 1, day: shifted.getDate() };
  }

  /** Year pillar: sexagenary cycle from the Julian day count. */
  private yearPillar(year: number, month: number, day: number): BaZiPillar {
    // Chinese New Year roughly Feb 4; before it the previous year's pillar applies.
    const effectiveYear = month < 2 || (month === 2 && day < 4) ? year - 1 : year;
    const offset = ((effectiveYear - 4) % 60 + 60) % 60;
    return this.makePillar(offset);
  }

  /** Month pillar: solar-term month, stem derived from year stem (Wu Hu Dun). */
  private monthPillar(year: number, month: number, day: number, yearPillar: BaZiPillar): BaZiPillar {
    const startDay = SOLAR_MONTH_START_DAYS[month - 1] ?? 5;
    const solarMonth = day < startDay ? month - 1 : month;
    // Branch: Yin (2) is the first month (around Feb 4).
    const branchIndex = ((solarMonth + 1) % 12 + 12) % 12;
    // Wu Hu Dun: first month stem depends on year stem parity.
    const yearStemIdx = yearPillar.stemIndex;
    const firstMonthStem = yearStemIdx % 5 === 0 ? 2 : yearStemIdx % 5 * 2 + 2;
    const monthsFromFirst = ((branchIndex - 2) + 12) % 12;
    const stemIndex = (firstMonthStem + monthsFromFirst) % 10;
    return this.makePillarByStemBranch(stemIndex, branchIndex);
  }

  /** Day pillar: continuous 60-day cycle anchored on the Julian day. */
  private dayPillar(jd: number): BaZiPillar {
    // JDN 2451912 (2001-01-01) was a Jia-Zi day (cycle offset 0).
    const offset = ((Math.floor(jd) - 2451912) % 60 + 60) % 60;
    return this.makePillar(offset);
  }

  /** Hour pillar: two-hour slots; stem from day stem (Wu Shu Dun). */
  private hourPillar(dayPillar: BaZiPillar, localHour: number): BaZiPillar {
    const branchIndex = Math.floor(((localHour + 1) % 24) / 2) % 12;
    const dayStemIdx = dayPillar.stemIndex;
    // Wu Shu Dun: Zi-hour stem depends on day stem parity.
    const ziHourStem = dayStemIdx % 5 === 0 ? 0 : dayStemIdx % 5 * 2 + 2;
    const stemIndex = (ziHourStem + branchIndex) % 10;
    return this.makePillarByStemBranch(stemIndex, branchIndex);
  }

  private makePillar(offset: number): BaZiPillar {
    return this.makePillarByStemBranch(offset % 10, offset % 12);
  }

  private makePillarByStemBranch(stemIndex: number, branchIndex: number): BaZiPillar {
    return {
      stemIndex,
      branchIndex,
      stem: STEMS[stemIndex],
      branch: BRANCHES[branchIndex],
      element: STEM_ELEMENTS[stemIndex],
      polarity: stemIndex % 2 === 0 ? 'Yang' : 'Yin',
      animal: ANIMALS[branchIndex],
    };
  }

  computeCompatibility(a: BaZiInput, b: BaZiInput): ChineseCompatibility {
    const chartA = this.computeBaZi(a);
    const chartB = this.computeBaZi(b);

    const animalA = chartA.zodiacAnimal;
    const animalB = chartB.zodiacAnimal;
    const idxA = ANIMALS.indexOf(animalA);
    const idxB = ANIMALS.indexOf(animalB);

    let score = 50; // baseline
    let animalRelation = 'neutral';

    if (idxA === idxB) {
      // Same animal: self-penalty — a well-known caution in Chinese astrology.
      score -= 20;
      animalRelation = 'same';
    } else if (CLASHES.some(([x, y]) => (x === idxA && y === idxB) || (y === idxA && x === idxB))) {
      score -= 30;
      animalRelation = 'clash';
    } else if (TRINE_GROUPS[idxA]?.includes(idxB)) {
      score += 30;
      animalRelation = 'trine';
    } else if (this.isSixHarmony(idxA, idxB)) {
      score += 20;
      animalRelation = 'harmony';
    }

    // Element interaction between the day masters (self elements).
    const elemRelation = this.elementRelation(chartA.dayMaster.element, chartB.dayMaster.element);
    score += elemRelation.score;

    score = Math.max(0, Math.min(100, score));

    const verdict =
      score >= 80 ? 'Excellent match' :
      score >= 60 ? 'Good match' :
      score >= 40 ? 'Neutral — effort required' :
      'Challenging — needs care';

    return {
      animals: [animalA, animalB],
      score,
      elementRelation: `${elemRelation.note} (${chartA.dayMaster.element} vs ${chartB.dayMaster.element})`,
      verdict,
      animalRelation,
    };
  }

  private isSixHarmony(i: number, j: number): boolean {
    // Liu He pairs: Zi-Chou, Yin-Hai, Mao-Xu, Chen-You, Si-Shen, Wu-Wei
    const pairs: [number, number][] = [[0, 1], [2, 11], [3, 10], [4, 9], [5, 8], [6, 7]];
    return pairs.some(([x, y]) => (x === i && y === j) || (y === i && x === j));
  }

  private elementRelation(a: string, b: string): { score: number; note: string } {
    const cycle = this.config.get('chineseElementCycle');
    const generative: Record<string, string> = {
      Wood: 'Fire', Fire: 'Earth', Earth: 'Metal', Metal: 'Water', Water: 'Wood',
    };
    const destructive: Record<string, string> = {
      Wood: 'Earth', Earth: 'Water', Water: 'Fire', Fire: 'Metal', Metal: 'Wood',
    };

    if (a === b) return { score: 10, note: 'Same element — mutual support' };

    // The configured cycle mode determines which relationships are emphasized:
    // 'generative' treats generative pairs as positive, destructive as negative.
    // 'destructive' flips the emphasis: destructive pairs are treated as
    // challenging-but-transformative (less negative), generative as supportive.
    const isGenerative = generative[a] === b;
    const isReceiving = generative[b] === a;
    const isDestructive = destructive[a] === b;
    const isReceivingDestructive = destructive[b] === a;

    if (cycle === 'generative') {
      if (isGenerative) return { score: 20, note: 'Generative cycle — nourishing' };
      if (isReceiving) return { score: 15, note: 'Receiving side — supportive' };
      if (isDestructive) return { score: -15, note: 'Destructive cycle — draining' };
      if (isReceivingDestructive) return { score: -10, note: 'Destructive from partner — cautious' };
    } else {
      // 'destructive' mode: destructive relationships are less severe,
      // generative relationships are still positive but slightly muted.
      if (isGenerative) return { score: 12, note: 'Supportive (muted in destructive mode)' };
      if (isReceiving) return { score: 10, note: 'Receiving (muted in destructive mode)' };
      if (isDestructive) return { score: -8, note: 'Destructive (transformative challenge)' };
      if (isReceivingDestructive) return { score: -5, note: 'Destructive from partner (manageable)' };
    }

    // No direct relationship: the configured cycle tilts the neutral score
    if (cycle === 'destructive') return { score: -5, note: 'Cautious neutrality' };
    return { score: 5, note: 'Neutral' };
  }

  private validateInput(input: BaZiInput): void {
    if (typeof input.year !== 'number' || input.year < 1900 || input.year > 2100) {
      throw new BadRequestException('Year is required and must be between 1900 and 2100');
    }
    if (typeof input.month !== 'number' || input.month < 1 || input.month > 12) {
      throw new BadRequestException('Month is required and must be 1-12');
    }
    if (typeof input.day !== 'number' || input.day < 1 || input.day > 31) {
      throw new BadRequestException('Day is required and must be 1-31');
    }
    const daysInMonth = new Date(input.year, input.month, 0).getDate();
    if (input.day > daysInMonth) {
      throw new BadRequestException(
        `Day is invalid for ${input.year}-${input.month}: that month has ${daysInMonth} days`,
      );
    }
    if (Number.isNaN(input.hour) || (input.hour !== undefined && (input.hour < 0 || input.hour > 23))) {
      throw new BadRequestException('Hour must be 0-23');
    }
    if (input.geo) {
      if (input.geo.latitude < -90 || input.geo.latitude > 90) {
        throw new BadRequestException('Latitude must be -90 to 90');
      }
      if (input.geo.longitude < -180 || input.geo.longitude > 180) {
        throw new BadRequestException('Longitude must be -180 to 180');
      }
    }
  }
}