import { Injectable, BadRequestException } from '@nestjs/common';
import { AstrologyConfigService } from './astrology-config.service';

/**
 * PalmistryService — Hast Rekha Shastra style palm reading.
 *
 * Reads structured palm features (no image required — the AI module extracts
 * these from a photo) and maps them to the same ten Vedic trait scores
 * (0..100) PhysiognomyService uses, so both readings can sit side by side.
 *
 * - Deterministic: identical features always give identical scores.
 * - Validates every feature against its allowed set; invalid input throws.
 * - School (Hast Rekha / Chinese / Western) is configurable.
 */

export interface PalmistryInput {
  handShape: HandShape;
  palmThickness: 'thin' | 'medium' | 'thick';
  fingerLength: 'short' | 'medium' | 'long' | 'very-long';
  thumbFlexibility: 'weak' | 'medium' | 'strong';
  lifeLine: LineQuality;
  headLine: LineQuality;
  heartLine: LineQuality;
  fateLine: 'clear' | 'faint' | 'broken' | 'absent' | 'branching';
}

export type HandShape = 'earth' | 'air' | 'water' | 'fire' | 'square' | 'long';
export type LineQuality = 'long-deep' | 'short-shallow' | 'curved' | 'straight' | 'chained' | 'broken';

export interface PalmistryReading {
  handShape: HandShape;
  /** Vedic trait scores, each 0..100 */
  traitScores: Record<TraitKey, number>;
  /** Plain-language summary of the reading */
  summary: string;
  /** Strengths derived from the top scores */
  strengths: string[];
  /** Cautions derived from the bottom scores */
  cautions: string[];
  /** School used for the reading */
  school: string;
}

export type TraitKey =
  | 'leadership'
  | 'communication'
  | 'wealth'
  | 'health'
  | 'wisdom'
  | 'creativity'
  | 'emotionalStability'
  | 'luck'
  | 'discipline'
  | 'spirituality';

/** All ten traits, in the order a reading lists them. */
const TRAIT_ORDER: TraitKey[] = [
  'leadership',
  'communication',
  'wealth',
  'health',
  'wisdom',
  'creativity',
  'emotionalStability',
  'luck',
  'discipline',
  'spirituality',
];

const VALID = {
  handShape: ['earth', 'air', 'water', 'fire', 'square', 'long'] as const,
  palmThickness: ['thin', 'medium', 'thick'] as const,
  fingerLength: ['short', 'medium', 'long', 'very-long'] as const,
  thumbFlexibility: ['weak', 'medium', 'strong'] as const,
  lifeLine: ['long-deep', 'short-shallow', 'curved', 'straight', 'chained', 'broken'] as const,
  headLine: ['long-deep', 'short-shallow', 'curved', 'straight', 'chained', 'broken'] as const,
  heartLine: ['long-deep', 'short-shallow', 'curved', 'straight', 'chained', 'broken'] as const,
  fateLine: ['clear', 'faint', 'broken', 'absent', 'branching'] as const,
};

/** Element shapes: base contributions per trait (elements are the elemental-hand reading). */
const HAND_BASE: Record<HandShape, Partial<Record<TraitKey, number>>> = {
  earth: { leadership: 70, discipline: 70, wealth: 65, health: 70 },
  air: { communication: 70, creativity: 65, wisdom: 65, leadership: 55 },
  water: { emotionalStability: 55, creativity: 70, spirituality: 65, communication: 65 },
  fire: { leadership: 75, luck: 65, creativity: 60, discipline: 50 },
  square: { discipline: 70, wealth: 65, health: 65, leadership: 60 },
  long: { wisdom: 70, spirituality: 65, wealth: 55, discipline: 60 },
};

const THICKNESS: Record<PalmistryInput['palmThickness'], Partial<Record<TraitKey, number>>> = {
  thin: { creativity: 10, health: -5, wealth: -5 },
  medium: {},
  thick: { health: 10, wealth: 10, discipline: 5, spirituality: -5 },
};

const FINGERS: Record<PalmistryInput['fingerLength'], Partial<Record<TraitKey, number>>> = {
  short: { discipline: -5, luck: 5, creativity: 5 },
  medium: {},
  long: { wisdom: 10, discipline: 5, wealth: 5 },
  'very-long': { wisdom: 15, spirituality: 10, luck: -5, communication: -5 },
};

const THUMB: Record<PalmistryInput['thumbFlexibility'], Partial<Record<TraitKey, number>>> = {
  weak: { discipline: 15, leadership: 5, creativity: -10 },
  medium: {},
  strong: { creativity: 10, leadership: 10, discipline: -5 },
};

/** The four major lines share one contribution table. */
const LINES: Record<LineQuality, Partial<Record<TraitKey, number>>> = {
  'long-deep': { health: 15, luck: 10, wisdom: 5 },
  'short-shallow': { health: -10, luck: -5, wealth: 5 },
  curved: { creativity: 10, emotionalStability: 5, communication: 5 },
  straight: { discipline: 10, communication: -5, wealth: 5 },
  chained: { emotionalStability: -10, health: -5, wisdom: 5 },
  broken: { luck: -10, emotionalStability: -5 },
};

const FATE: Record<PalmistryInput['fateLine'], Partial<Record<TraitKey, number>>> = {
  clear: { discipline: 15, luck: 10, wealth: 10, leadership: 5 },
  faint: { discipline: -5, luck: 5 },
  broken: { luck: -10 },
  absent: { discipline: -10, luck: -5 },
  branching: { luck: 5, creativity: 5 },
};

const TRAIT_LABEL: Record<TraitKey, string> = {
  leadership: 'leadership',
  communication: 'communication',
  wealth: 'wealth',
  health: 'health',
  wisdom: 'wisdom',
  creativity: 'creativity',
  emotionalStability: 'emotional stability',
  luck: 'luck',
  discipline: 'discipline',
  spirituality: 'spirituality',
};

@Injectable()
export class PalmistryService {
  constructor(private readonly config: AstrologyConfigService) {}

  readFeatures(features: PalmistryInput): PalmistryReading {
    this.validate(features);

    const school = this.config.get('palmistrySchool') ?? 'Hast Rekha';
    const traitScores = {} as Record<TraitKey, number>;
    const keys = TRAIT_ORDER;

    for (const key of keys) {
      let score = 50; // neutral base
      score += HAND_BASE[features.handShape][key] ?? 0;
      score += THICKNESS[features.palmThickness][key] ?? 0;
      score += FINGERS[features.fingerLength][key] ?? 0;
      score += THUMB[features.thumbFlexibility][key] ?? 0;
      // The four major lines each contribute; health/luck read the life line
      // strongest, the head line the mind, the heart line the emotions,
      // the fate line career and discipline.
      score += LINES[features.lifeLine][key] ?? 0;
      score += 0.5 * (LINES[features.headLine][key] ?? 0);
      score += 0.5 * (LINES[features.heartLine][key] ?? 0);
      score += FATE[features.fateLine][key] ?? 0;
      traitScores[key] = Math.max(0, Math.min(100, score));
    }

    const sorted = keys
      .slice()
      .sort((a, b) => traitScores[b] - traitScores[a]);

    const strengths = sorted.slice(0, 3).map(
      k => `Strong ${TRAIT_LABEL[k]} — a natural aptitude to develop.`,
    );
    const cautions = sorted.slice(-3).reverse().map(
      k => `Weaker ${TRAIT_LABEL[k]} — areas to consciously work on.`,
    );

    const summary =
      `An ${features.handShape} hand with a ${features.fateLine} fate line and a ` +
      `${features.lifeLine} life line: the palm shows its strongest influence in ` +
      `${TRAIT_LABEL[sorted[0]]} and ${TRAIT_LABEL[sorted[1]]}, ` +
      `read under the ${school} school of palmistry.`;

    return {
      handShape: features.handShape,
      traitScores,
      summary,
      strengths,
      cautions,
      school,
    };
  }

  private validate(features: PalmistryInput): void {
    const checks: [string, unknown, readonly string[]][] = [
      ['handShape', features.handShape, VALID.handShape],
      ['palmThickness', features.palmThickness, VALID.palmThickness],
      ['fingerLength', features.fingerLength, VALID.fingerLength],
      ['thumbFlexibility', features.thumbFlexibility, VALID.thumbFlexibility],
      ['lifeLine', features.lifeLine, VALID.lifeLine],
      ['headLine', features.headLine, VALID.headLine],
      ['heartLine', features.heartLine, VALID.heartLine],
      ['fateLine', features.fateLine, VALID.fateLine],
    ];
    for (const [name, value, allowed] of checks) {
      if (!allowed.includes(value as string)) {
        throw new BadRequestException(
          `Invalid ${name} '${value}'. Allowed: ${allowed.join(', ')}.`,
        );
      }
    }
  }
}