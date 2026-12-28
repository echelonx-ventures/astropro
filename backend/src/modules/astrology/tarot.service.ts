import { Injectable, BadRequestException } from '@nestjs/common';
import { AstrologyConfigService } from './astrology-config.service';

/**
 * TarotService — full 78-card tarot deck with deterministic, seeded draws.
 *
 * - 22 majors + 14 cards in each of 4 suits (cup, sword, wand, pentacle).
 * - Seeded PRNG (mulberry32) so the same seed always yields the same draw —
 *   required for reproducible, testable readings.
 * - 4 spreads: three-card, celtic-cross, relationship, horseshoe.
 * - Cards are never drawn twice within one spread.
 */

export type TarotSuit = 'major' | 'cup' | 'sword' | 'wand' | 'pentacle';

export interface TarotCard {
  id: number;
  name: string;
  suit: TarotSuit;
  /** Major arcana number 0..21 or minor rank 1..14 within the suit */
  rank: number;
  /** Upright meaning (short) */
  upright: string;
  /** Reversed meaning (short) */
  reversed: string;
}

export interface TarotDrawnCard {
  card: TarotCard;
  /** Position label within the spread */
  position: string;
  orientation: 'upright' | 'reversed';
  /** 1-based draw index */
  index: number;
}

export const TAROT_SPREADS = ['three-card', 'celtic-cross', 'relationship', 'horseshoe'] as const;
export type TarotSpread = (typeof TAROT_SPREADS)[number];

export interface TarotReading {
  spread: TarotSpread;
  seed: string;
  deck: string;
  question?: string;
  cards: TarotDrawnCard[];
  /** Synthesis note derived from the majors/minors balance */
  synthesis: string;
}

export interface TarotDeck {
  deck: string;
  cards: TarotCard[];
}

const SUIT_NAMES: TarotSuit[] = ['cup', 'sword', 'wand', 'pentacle'];
const SUIT_LABEL: Record<string, string> = {
  cup: 'Cups',
  sword: 'Swords',
  wand: 'Wands',
  pentacle: 'Pentacles',
};

const MAJOR_NAMES = [
  'The Fool', 'The Magician', 'The High Priestess', 'The Empress', 'The Emperor',
  'The Hierophant', 'The Lovers', 'The Chariot', 'Strength', 'The Hermit',
  'Wheel of Fortune', 'Justice', 'The Hanged Man', 'Death', 'Temperance',
  'The Devil', 'The Tower', 'The Star', 'The Moon', 'The Sun', 'Judgement', 'The World',
];

const MAJOR_MEANINGS: [string, string][] = [
  ['New beginnings, instinct, free spirit', 'Recklessness, fear of the unknown, stagnation'],
  ['Willpower, action, manifestation', 'Deception, manipulation, untapped power'],
  ['Intuition, mystery, inner knowing', 'Disconnection, hidden truths, emotional blockage'],
  ['Nurture, abundance, nature', 'Creative block, dependence, smothering'],
  ['Authority, structure, control', 'Tyranny, rigidity, domination'],
  ['Tradition, guidance, learning', 'Rebellion, dogma, empty ritual'],
  ['Love, harmony, relationship choices', 'Indecision, imbalance, poor choices'],
  ['Direction, willpower, victory', 'Lack of direction, aggression, defeated'],
  ['Courage, patience, compassion', 'Self-doubt, insecurity, raw emotion'],
  ['Solitude, reflection, guidance', 'Isolation, loneliness, lost way'],
  ['Change, opportunity, turning point', 'Bad luck, clinging, resistance to change'],
  ['Justice, fairness, truth', 'Imbalance, dishonesty, avoidance of accountability'],
  ['Perspective, pause, surrender', 'Stalling, martyrdom, fear of sacrifice'],
  ['Endings, transformation, release', 'Resistance to change, fear, stagnation'],
  ['Balance, moderation, patience', 'Imbalance, extremes, impatience'],
  ['Attachment, temptation, materialism', 'Liberation, releasing limiting patterns'],
  ['Upheaval, revelation, sudden change', 'Fear of change, averting disaster, personal awakening'],
  ['Hope, faith, renewal, serenity', 'Discouragement, broken faith, insecurity'],
  ['Illusion, fear, subconscious, dream', 'Confusion, repressed emotion, overcoming fear'],
  ['Joy, success, vitality, clarity', 'Sadness, dimmed success, delayed joy'],
  ['Rebirth, judgement, reckoning', 'Self-doubt, refusal of the call, harsh judgement'],
  ['Completion, integration, fulfilment', 'Incompletion, shortcuts, lack of closure'],
];

const MINOR_RANKS = [
  'Ace', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight',
  'Nine', 'Ten', 'Page', 'Knight', 'Queen', 'King',
];

const MINOR_THEME: Record<string, [string, string]> = {
  Ace: ['new venture, seed, potential', 'missed opportunity, delayed start, seedling'],
  Two: ['partnership, balance, decision', 'imbalance, indecision, broken partnership'],
  Three: ['growth, collaboration, creation', 'delays, lack of support, isolation'],
  Four: ['stability, rest, consolidation', 'restlessness, exhaustion, instability'],
  Five: ['loss, hardship, upheaval', 'recovery, improvement, easing of loss'],
  Six: ['transition, change, exchange', 'resistance to change, one-sided giving'],
  Seven: ['assessment, patience, strategy', 'impatience, confusion, poor planning'],
  Eight: ['movement, craft, dedication', 'stagnation, perfectionism, aimlessness'],
  Nine: ['mastery, culmination, near-completion', 'anxiety, over-caution, unfulfilled'],
  Ten: ['fulfilment, legacy, completion', 'burden, overload, slow collapse'],
  Page: ['message, curiosity, news', 'bad news, distraction, immaturity'],
  Knight: ['action, pursuit, energy', 'recklessness, haste, frustration'],
  Queen: ['mastery, nurture, authority', 'jealousy, insecurity, domination'],
  King: ['mastery, leadership, control', 'tyranny, rigidity, weakness'],
};

@Injectable()
export class TarotService {
  constructor(private readonly config: AstrologyConfigService) {}

  getDeck(): TarotDeck {
    const cards: TarotCard[] = [];
    for (let i = 0; i < MAJOR_NAMES.length; i++) {
      cards.push({
        id: i,
        name: MAJOR_NAMES[i],
        suit: 'major',
        rank: i,
        upright: MAJOR_MEANINGS[i][0],
        reversed: MAJOR_MEANINGS[i][1],
      });
    }
    for (const suit of SUIT_NAMES) {
      for (let rank = 0; rank < MINOR_RANKS.length; rank++) {
        const rankName = MINOR_RANKS[rank];
        const theme = MINOR_THEME[rankName];
        cards.push({
          id: 22 + SUIT_NAMES.indexOf(suit) * 14 + rank,
          name: `${rankName} of ${SUIT_LABEL[suit]}`,
          suit,
          rank: rank + 1,
          upright: `${theme[0]} — ${suit} energy`,
          reversed: `${theme[1]} — reversed ${suit} energy`,
        });
      }
    }
    return { deck: this.config.get('tarotDeck'), cards };
  }

  /**
   * Deterministic draw. Same seed + same spread => identical cards.
   * Throws for unknown spread names.
   */
  drawSpread(spread: TarotSpread, seed: string, question?: string): TarotReading {
    const positions = this.spreadPositions(spread);
    const deck = this.getDeck().cards;
    const rand = this.mulberry32(this.hashSeed(seed));

    // Fisher-Yates on the deck indices so no card repeats within a spread.
    const indices = deck.map((_, i) => i);
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }

    const reversedChance = this.config.get('tarotReversedChance');
    const drawn: TarotDrawnCard[] = positions.map((position, i) => {
      const card = deck[indices[i]];
      const orientation = rand() < reversedChance ? 'reversed' : 'upright';
      return { card, position, orientation, index: i + 1 };
    });

    return {
      spread,
      seed,
      deck: this.config.get('tarotDeck'),
      question,
      cards: drawn,
      synthesis: this.synthesize(drawn),
    };
  }

  private spreadPositions(spread: TarotSpread): string[] {
    switch (spread) {
      case 'three-card':
        return ['Past', 'Present', 'Future'];
      case 'celtic-cross':
        return [
          'Present', 'Challenge', 'Foundation (root)', 'Possible past',
          'Possible future', 'Goal (crown)', 'Immediate future', 'Querent attitude',
          'External influences', 'Hopes and fears', 'Outcome', 'Final outcome',
        ];
      case 'relationship':
        return ['Your side', 'Their side', 'Connection', 'Challenges', 'Potential'];
      case 'horseshoe':
        return [
          'Past', 'Present', 'Future', 'Hidden influences', 'Advice',
          'Environment', 'Outcome',
        ];
      default:
        throw new BadRequestException(`Unknown tarot spread: ${spread}`);
    }
  }

  /** Simple synthesis from the major/minor balance of the draw. */
  private synthesize(drawn: TarotDrawnCard[]): string {
    const majors = drawn.filter(d => d.card.suit === 'major').length;
    const reversed = drawn.filter(d => d.orientation === 'reversed').length;
    const total = drawn.length;

    if (majors >= Math.ceil(total / 2)) {
      return 'Majority major arcana — a fated or life-changing phase is prominent.';
    }
    if (reversed >= Math.ceil(total / 2)) {
      return 'Many reversed cards — internal blocks or delays dominate the reading.';
    }
    return 'Balanced draw — a mix of outer circumstances and inner work is indicated.';
  }

  /** 32-bit string hash (FNV-1a) for the seed. */
  private hashSeed(seed: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < seed.length; i++) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }

  /** Deterministic PRNG (mulberry32): returns a function producing [0,1). */
  private mulberry32(seed: number): () => number {
    let a = seed;
    return () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
}