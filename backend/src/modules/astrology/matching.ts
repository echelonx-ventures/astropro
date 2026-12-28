import { nadiOf, NADIS, relationOf, SIGN_LORDS, SIGNS } from './tables';

/**
 * Ashtakoota: eight tests worth 36 points, from the Moon's place in both charts.
 *
 * All traditions agree on the eight tests and what each is worth. They differ on some
 * points in between for Vashya, Yoni and Gana; those tables are as in the program Maitreya.
 */

export interface MoonPlace {
  /** Longitude in the Indian zodiac */
  longitude: number;
  /** 0 is Mesha */
  sign: number;
  /** 0 is Ashwini */
  nakshatra: number;
}

export interface Koota {
  koota: string;
  maxPoints: number;
  earnedPoints: number;
  description: string;
}

// Fire signs are Kshatriya, earth Vaishya, air Shudra, water Brahmin.
const VARNA = [2, 1, 0, 3];

const VASHYA = { Quadruped: 0, Human: 1, Water: 2, Forest: 3, Insect: 4 };
const VASHYA_POINTS = [
  [2, 1, 0.5, 0, 1],
  [0, 2, 1, 0, 1],
  [0, 1, 2, 0, 1],
  [0.5, 0.5, 1, 2, 0],
  [0, 1, 1, 0, 2],
];

function vashyaOf({ sign, longitude }: MoonPlace): number {
  const isFirstHalf = longitude % 30 < 15;
  const { Quadruped, Human, Water, Forest, Insect } = VASHYA;
  return [Quadruped, Quadruped, Human, Water, Forest, Human, Human, Insect, isFirstHalf ? Human : Quadruped, isFirstHalf ? Quadruped : Water, Human, Water][sign];
}

const YONIS = ['Horse', 'Buffalo', 'Lion', 'Elephant', 'Sheep', 'Monkey', 'Mongoose', 'Serpent', 'Deer', 'Dog', 'Cat', 'Rat', 'Tiger', 'Cow'];
const NAKSHATRA_YONI = [
  'Horse', 'Elephant', 'Sheep', 'Serpent', 'Serpent', 'Dog', 'Cat', 'Sheep', 'Cat',
  'Rat', 'Rat', 'Cow', 'Buffalo', 'Tiger', 'Buffalo', 'Tiger', 'Deer', 'Deer',
  'Dog', 'Monkey', 'Mongoose', 'Monkey', 'Lion', 'Horse', 'Lion', 'Cow', 'Elephant',
];
const YONI_POINTS = [
  [4, 0, 1, 2, 3, 2, 2, 1, 3, 2, 3, 3, 1, 3],
  [0, 4, 1, 2, 3, 2, 2, 2, 3, 2, 2, 2, 1, 3],
  [1, 1, 4, 0, 1, 2, 2, 2, 1, 1, 2, 1, 2, 1],
  [2, 3, 0, 4, 2, 2, 2, 2, 2, 2, 3, 2, 1, 2],
  [3, 3, 1, 2, 4, 0, 3, 1, 3, 2, 3, 2, 1, 3],
  [2, 2, 2, 2, 0, 4, 2, 1, 2, 2, 2, 2, 1, 2],
  [2, 2, 2, 2, 3, 2, 4, 0, 2, 1, 2, 2, 2, 2],
  [1, 2, 2, 2, 1, 1, 0, 4, 1, 1, 1, 1, 2, 1],
  [3, 2, 1, 2, 3, 2, 2, 1, 4, 0, 2, 2, 1, 2],
  [2, 2, 1, 2, 2, 2, 1, 1, 0, 4, 1, 1, 1, 1],
  [3, 2, 2, 3, 3, 2, 2, 1, 2, 1, 4, 0, 2, 2],
  [3, 2, 1, 2, 2, 2, 2, 1, 2, 1, 0, 4, 2, 2],
  [1, 1, 2, 1, 1, 1, 2, 2, 1, 1, 2, 2, 4, 0],
  [3, 3, 1, 2, 3, 2, 2, 1, 2, 1, 2, 2, 0, 4],
];

const GANAS = ['Deva', 'Manushya', 'Rakshasa'];
const NAKSHATRA_GANA = [0, 1, 2, 1, 0, 1, 0, 0, 2, 2, 1, 1, 0, 2, 0, 2, 0, 2, 2, 1, 1, 0, 2, 2, 1, 1, 0];
const GANA_POINTS = [
  [6, 5, 1],
  [6, 6, 0],
  [0, 0, 6],
];

const GRAHA_POINTS: Record<string, number> = {
  'friend friend': 5, 'friend neutral': 4, 'neutral neutral': 3, 'enemy friend': 1, 'enemy neutral': 0.5, 'enemy enemy': 0,
};

function graha(a: string, b: string): number {
  return a === b ? 5 : GRAHA_POINTS[[relationOf(a, b), relationOf(b, a)].sort().join(' ')];
}

/** Counted from one star to the other, the third, fifth and seventh of each nine are bad. */
const tara = (from: number, to: number) => ([2, 4, 6].includes(((to - from + 27) % 27) % 9) ? 0 : 1.5);

export function ashtakoota(groom: MoonPlace, bride: MoonPlace): Koota[] {
  const lords = [SIGN_LORDS[SIGNS[groom.sign]], SIGN_LORDS[SIGNS[bride.sign]]];
  const yonis = [NAKSHATRA_YONI[groom.nakshatra], NAKSHATRA_YONI[bride.nakshatra]];
  const ganas = [NAKSHATRA_GANA[groom.nakshatra], NAKSHATRA_GANA[bride.nakshatra]];
  const nadis = [nadiOf(groom.nakshatra), nadiOf(bride.nakshatra)];
  // Signs that are 2 and 12, 5 and 9, or 6 and 8 from each other.
  const isBhakootBad = [1, 4, 5, 7, 8, 11].includes((bride.sign - groom.sign + 12) % 12);

  return [
    { koota: 'Varna', maxPoints: 1, earnedPoints: VARNA[groom.sign % 4] >= VARNA[bride.sign % 4] ? 1 : 0, description: 'Outlook on life and duty' },
    { koota: 'Vashya', maxPoints: 2, earnedPoints: VASHYA_POINTS[vashyaOf(groom)][vashyaOf(bride)], description: 'Mutual attraction and influence' },
    { koota: 'Tara', maxPoints: 3, earnedPoints: tara(groom.nakshatra, bride.nakshatra) + tara(bride.nakshatra, groom.nakshatra), description: 'Health and good fortune together' },
    { koota: 'Yoni', maxPoints: 4, earnedPoints: YONI_POINTS[YONIS.indexOf(yonis[0])][YONIS.indexOf(yonis[1])], description: `Physical closeness: ${yonis[0]} and ${yonis[1]}` },
    { koota: 'Graha Maitri', maxPoints: 5, earnedPoints: graha(lords[0], lords[1]), description: `Friendship of the Moon sign lords: ${lords[0]} and ${lords[1]}` },
    { koota: 'Gana', maxPoints: 6, earnedPoints: GANA_POINTS[ganas[0]][ganas[1]], description: `Temperament: ${GANAS[ganas[0]]} and ${GANAS[ganas[1]]}` },
    { koota: 'Bhakoot', maxPoints: 7, earnedPoints: isBhakootBad ? 0 : 7, description: 'Family, growth and prosperity' },
    { koota: 'Nadi', maxPoints: 8, earnedPoints: nadis[0] === nadis[1] ? 0 : 8, description: `Health and children: ${NADIS[nadis[0]]} and ${NADIS[nadis[1]]}` },
  ];
}
