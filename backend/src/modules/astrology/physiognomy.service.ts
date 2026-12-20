import { Injectable, BadRequestException } from '@nestjs/common';
import { AstrologyConfigService } from './astrology-config.service';

/**
 * PhysiognomyService — Samudrika Shaastra style face reading.
 *
 * Reads structured facial features (no image required — the AI module can
 * extract these from a photo later) and maps them to Vedic trait scores
 * (0..100) for ten traits: leadership, communication, wealth, health,
 * wisdom, creativity, emotional stability, luck, discipline, spirituality.
 *
 * - Deterministic: identical features always give identical scores.
 * - Validates every feature against its allowed set; invalid input throws.
 * - School (Samudrika / Chinese / Western) is configurable.
 */

export interface PhysiognomyInput {
  faceShape: FaceShape;
  foreheadHeight: 'low' | 'medium' | 'high' | 'very-high';
  eyeShape: EyeShape;
  noseShape: NoseShape;
  lipShape: LipShape;
  chinShape: ChinShape;
  earSize: 'small' | 'medium' | 'large';
  skinTone: 'fair' | 'golden' | 'wheatish' | 'brown' | 'dark';
}

export type FaceShape = 'oval' | 'round' | 'square' | 'oblong' | 'heart' | 'diamond';
export type EyeShape = 'almond' | 'round' | 'deep-set' | 'prominent' | 'upturned' | 'downturned';
export type NoseShape = 'straight' | 'snub' | 'aquiline' | 'bulbous' | 'broad' | 'thin';
export type LipShape = 'full' | 'thin' | 'medium' | 'wide' | 'downward' | 'upward';
export type ChinShape = 'pointed' | 'rounded' | 'square' | 'weak' | 'double' | 'prominent';

export interface PhysiognomyReading {
  faceShape: FaceShape;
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

const VALID = {
  faceShape: ['oval', 'round', 'square', 'oblong', 'heart', 'diamond'] as const,
  foreheadHeight: ['low', 'medium', 'high', 'very-high'] as const,
  eyeShape: ['almond', 'round', 'deep-set', 'prominent', 'upturned', 'downturned'] as const,
  noseShape: ['straight', 'snub', 'aquiline', 'bulbous', 'broad', 'thin'] as const,
  lipShape: ['full', 'thin', 'medium', 'wide', 'downward', 'upward'] as const,
  chinShape: ['pointed', 'rounded', 'square', 'weak', 'double', 'prominent'] as const,
  earSize: ['small', 'medium', 'large'] as const,
  skinTone: ['fair', 'golden', 'wheatish', 'brown', 'dark'] as const,
};

/** Base contributions: feature value -> partial score per trait. */
const FACE_BASE: Record<FaceShape, Partial<Record<TraitKey, number>>> = {
  oval: { leadership: 60, communication: 60, wealth: 60, health: 65, wisdom: 65, creativity: 60, emotionalStability: 65, luck: 60, discipline: 60, spirituality: 60 },
  round: { leadership: 50, communication: 70, wealth: 65, health: 70, wisdom: 55, creativity: 65, emotionalStability: 60, luck: 70, discipline: 50, spirituality: 60 },
  square: { leadership: 75, communication: 55, wealth: 65, health: 70, wisdom: 60, creativity: 50, emotionalStability: 70, luck: 50, discipline: 75, spirituality: 50 },
  oblong: { leadership: 60, communication: 55, wealth: 60, health: 60, wisdom: 75, creativity: 65, emotionalStability: 60, luck: 55, discipline: 65, spirituality: 65 },
  heart: { leadership: 65, communication: 70, wealth: 60, health: 60, wisdom: 60, creativity: 70, emotionalStability: 55, luck: 60, discipline: 55, spirituality: 65 },
  diamond: { leadership: 60, communication: 60, wealth: 55, health: 55, wisdom: 65, creativity: 70, emotionalStability: 55, luck: 60, discipline: 60, spirituality: 70 },
};

const FOREHEAD: Record<PhysiognomyInput['foreheadHeight'], Partial<Record<TraitKey, number>>> = {
  low: { wisdom: -15, discipline: 10, wealth: 5, leadership: -5 },
  medium: { wisdom: 5, discipline: 5, wealth: 5, leadership: 5 },
  high: { wisdom: 15, creativity: 10, leadership: 5, discipline: -5 },
  'very-high': { wisdom: 20, creativity: 15, leadership: 5, discipline: -10, spirituality: 5 },
};

const EYES: Record<EyeShape, Partial<Record<TraitKey, number>>> = {
  almond: { communication: 10, leadership: 5, wisdom: 5, emotionalStability: 5 },
  round: { luck: 10, creativity: 10, emotionalStability: 5, leadership: -5 },
  'deep-set': { wisdom: 15, spirituality: 10, luck: -10, health: -5 },
  prominent: { creativity: 10, communication: 5, health: 5, wealth: -5 },
  upturned: { leadership: 10, communication: 10, luck: 5, emotionalStability: -5 },
  downturned: { wisdom: 10, emotionalStability: -10, wealth: -5, spirituality: 5 },
};

const NOSE: Record<NoseShape, Partial<Record<TraitKey, number>>> = {
  straight: { wealth: 10, leadership: 10, discipline: 5, emotionalStability: 5 },
  snub: { luck: 10, creativity: 10, wealth: -5, leadership: -5 },
  aquiline: { leadership: 15, spirituality: 10, wealth: 5, health: -5 },
  bulbous: { wealth: 15, luck: 10, communication: 5, discipline: -5 },
  broad: { health: 10, wealth: 5, discipline: 5, wisdom: -5 },
  thin: { discipline: 10, wisdom: 5, wealth: -10, luck: -5 },
};

const LIPS: Record<LipShape, Partial<Record<TraitKey, number>>> = {
  full: { creativity: 10, communication: 10, emotionalStability: 5, discipline: -5 },
  thin: { discipline: 10, wealth: 5, communication: -5, creativity: -5 },
  medium: { communication: 5, emotionalStability: 5, luck: 5 },
  wide: { communication: 10, luck: 5, leadership: 5, discipline: -5 },
  downward: { emotionalStability: -10, luck: -5, wealth: -5, wisdom: 5 },
  upward: { communication: 5, leadership: 5, creativity: 5, emotionalStability: -5 },
};

const CHIN: Record<ChinShape, Partial<Record<TraitKey, number>>> = {
  pointed: { creativity: 10, spirituality: 5, discipline: -5, health: -5 },
  rounded: { luck: 10, emotionalStability: 5, wealth: 5, leadership: -5 },
  square: { discipline: 15, leadership: 10, emotionalStability: 5, creativity: -5 },
  weak: { discipline: -10, leadership: -10, emotionalStability: -5, wealth: -5 },
  double: { wealth: 10, luck: 10, health: 5, leadership: -5 },
  prominent: { leadership: 10, discipline: 10, wisdom: 5, emotionalStability: -5 },
};

const EARS: Record<PhysiognomyInput['earSize'], Partial<Record<TraitKey, number>>> = {
  small: { wealth: -5, wisdom: -5, spirituality: 5 },
  medium: { wealth: 5, wisdom: 5, luck: 5 },
  large: { wisdom: 15, spirituality: 10, wealth: 5, leadership: -5 },
};

const SKIN: Record<PhysiognomyInput['skinTone'], Partial<Record<TraitKey, number>>> = {
  fair: { health: 5, creativity: 5 },
  golden: { luck: 5, wealth: 5, health: 5 },
  wheatish: { health: 5, discipline: 5 },
  brown: { discipline: 5, wisdom: 5 },
  dark: { spirituality: 10, wisdom: 5, luck: -5 },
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
export class PhysiognomyService {
  constructor(private readonly config: AstrologyConfigService) {}

  readFeatures(features: PhysiognomyInput): PhysiognomyReading {
    this.validate(features);

    const school = this.config.get('physiognomySchool');
    const traitScores = {} as Record<TraitKey, number>;
    const keys = Object.keys(FACE_BASE.oval) as TraitKey[];

    for (const key of keys) {
      let score = 50; // neutral base
      score += FACE_BASE[features.faceShape][key] ?? 0;
      score += FOREHEAD[features.foreheadHeight][key] ?? 0;
      score += EYES[features.eyeShape][key] ?? 0;
      score += NOSE[features.noseShape][key] ?? 0;
      score += LIPS[features.lipShape][key] ?? 0;
      score += CHIN[features.chinShape][key] ?? 0;
      score += EARS[features.earSize][key] ?? 0;
      score += SKIN[features.skinTone][key] ?? 0;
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
      `A ${features.faceShape} face with ${features.eyeShape} eyes and a ${features.noseShape} nose: ` +
      `the face shows its strongest influence in ${TRAIT_LABEL[sorted[0]]} and ${TRAIT_LABEL[sorted[1]]}, ` +
      `read under the ${school} school of physiognomy.`;

    return {
      faceShape: features.faceShape,
      traitScores,
      summary,
      strengths,
      cautions,
      school,
    };
  }

  private validate(features: PhysiognomyInput): void {
    const checks: [string, unknown, readonly string[]][] = [
      ['faceShape', features.faceShape, VALID.faceShape],
      ['foreheadHeight', features.foreheadHeight, VALID.foreheadHeight],
      ['eyeShape', features.eyeShape, VALID.eyeShape],
      ['noseShape', features.noseShape, VALID.noseShape],
      ['lipShape', features.lipShape, VALID.lipShape],
      ['chinShape', features.chinShape, VALID.chinShape],
      ['earSize', features.earSize, VALID.earSize],
      ['skinTone', features.skinTone, VALID.skinTone],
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