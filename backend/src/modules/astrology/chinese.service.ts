import { Injectable } from '@nestjs/common';
import { AstrologyConfigService } from './astrology-config.service';
import { BirthDto, momentOf } from './birth';
import { chineseNewYear } from './chinese-calendar';
import { julianDay, positionOf, turn } from './sky';

/**
 * Chinese zodiac and BaZi (Four Pillars of Destiny).
 *
 * Year and month change with the Sun, not on fixed dates: the year when the Sun reaches
 * 315 degrees (Lichun, about 4 February), the months every 30 degrees after that.
 * Day and hour follow the Sun over the place of birth, not the clock on the wall.
 */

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
  /** Null if the time of birth is unknown */
  hour: BaZiPillar | null;
  /** Day-master (day stem) — the self element in BaZi */
  dayMaster: { stem: string; element: string; polarity: 'Yin' | 'Yang' };
  /** Five-element balance of the whole chart (Wood/Fire/Earth/Metal/Water) */
  elementBalance: Record<string, number>;
  /** Animal of the year of birth */
  zodiacAnimal: string;
  /**
   * When the year begins (setting). Solar: at Lichun. Lunar: at Chinese New Year.
   * Standard: at Lichun for the pillars, at Chinese New Year for the animal, as most people know it.
   */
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

/** Trine groups (san he) for the animal compatibility. */
const TRINE_GROUPS: Record<number, number[]> = {
  0: [0, 4, 8],   // Rat, Dragon, Monkey (Water)
  1: [1, 5, 9],   // Ox, Snake, Rooster (Metal)
  2: [2, 6, 10],  // Tiger, Horse, Dog (Fire)
  3: [3, 7, 11],  // Rabbit, Goat, Pig (Wood)
};

/** Six clashes (chong): pairs of branches that clash. */
const CLASHES: [number, number][] = [[0, 6], [1, 7], [2, 8], [3, 9], [4, 10], [5, 11]];

const SUN = 0;
/** Where the Sun stands when the solar year begins. */
const LICHUN = 315;

@Injectable()
export class ChineseService {
  constructor(private readonly config: AstrologyConfigService) {}

  getZodiac(year: number): string {
    return ZODIAC_ANIMALS[(((year - 4) % 12) + 12) % 12];
  }

  computeBaZi(input: BirthDto): BaZiChart {
    const { at, isTimeKnown } = momentOf(input);
    const jd = julianDay(at);
    const calendar = this.config.get('chineseCalendar');

    const sun = positionOf(jd, SUN).longitude;
    const solarYear = input.month <= 2 && sun < LICHUN ? input.year - 1 : input.year;
    const lunarYear = jd < chineseNewYear(input.year) ? input.year - 1 : input.year;

    const year = this.makePillar((((calendar === 'Lunar' ? lunarYear : solarYear) - 4) % 60 + 60) % 60);
    const month = this.monthPillar(sun, solarYear);
    // A new day begins with the first of the twelve double hours, at 23:00 by the Sun over that place.
    // Without a time of birth it is the day on the calendar.
    const solar = isTimeKnown ? jd + input.longitude / 360 + 1 / 24 : julianDay(new Date(Date.UTC(input.year, input.month - 1, input.day, 12)));
    // 1 January 2000 was day 55 of the sixty: Wu Wu.
    const day = this.makePillar((Math.floor(solar + 0.5) + 49) % 60);
    const hour = isTimeKnown ? this.hourPillar(day, Math.floor(((solar + 0.5) % 1) * 12)) : null;

    const elementBalance: Record<string, number> = { Wood: 0, Fire: 0, Earth: 0, Metal: 0, Water: 0 };
    for (const pillar of [year, month, day, hour]) {
      if (!pillar) continue;
      elementBalance[pillar.element] += 1;
      elementBalance[BRANCH_ELEMENTS[pillar.branchIndex]] += 0.5;
    }

    return {
      year,
      month,
      day,
      hour,
      dayMaster: { stem: day.stem, element: day.element, polarity: day.polarity },
      elementBalance,
      zodiacAnimal: this.getZodiac(calendar === 'Solar' ? solarYear : lunarYear),
      calendar,
    };
  }

  /** The first month (Yin) starts at Lichun; its stem follows from that of the year ("five tigers"). */
  private monthPillar(sun: number, solarYear: number): BaZiPillar {
    const months = Math.floor(turn(sun - LICHUN) / 30);
    const yearStem = (((solarYear - 4) % 10) + 10) % 10;
    return this.makePillarByStemBranch(((yearStem % 5) * 2 + 2 + months) % 10, (months + 2) % 12);
  }

  /** The stem of the first double hour follows from that of the day ("five rats"). */
  private hourPillar(day: BaZiPillar, branch: number): BaZiPillar {
    return this.makePillarByStemBranch(((day.stemIndex % 5) * 2 + branch) % 10, branch);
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

  computeCompatibility(a: BirthDto, b: BirthDto): ChineseCompatibility {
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
}
