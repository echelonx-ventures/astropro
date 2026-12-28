/** Fixed tables of Indian astrology that several engines use. */

export const SIGNS = ['Mesha', 'Vrishabha', 'Mithuna', 'Karka', 'Simha', 'Kanya', 'Tula', 'Vrishchika', 'Dhanu', 'Makara', 'Kumbha', 'Meena'];

export const SIGN_LORDS: Record<string, string> = {
  Mesha: 'Mars', Vrishabha: 'Venus', Mithuna: 'Mercury', Karka: 'Moon',
  Simha: 'Sun', Kanya: 'Mercury', Tula: 'Venus', Vrishchika: 'Mars',
  Dhanu: 'Jupiter', Makara: 'Saturn', Kumbha: 'Saturn', Meena: 'Jupiter',
};

/** How a planet sees the others. Those not named are neutral to it. It need not be mutual. */
export const RELATIONS: Record<string, { friends: string[]; enemies: string[] }> = {
  Sun: { friends: ['Moon', 'Mars', 'Jupiter'], enemies: ['Venus', 'Saturn'] },
  Moon: { friends: ['Sun', 'Mercury'], enemies: [] },
  Mars: { friends: ['Sun', 'Moon', 'Jupiter'], enemies: ['Mercury'] },
  Mercury: { friends: ['Sun', 'Venus'], enemies: ['Moon'] },
  Jupiter: { friends: ['Sun', 'Moon', 'Mars'], enemies: ['Mercury', 'Venus'] },
  Venus: { friends: ['Mercury', 'Saturn'], enemies: ['Sun', 'Moon'] },
  Saturn: { friends: ['Mercury', 'Venus'], enemies: ['Sun', 'Moon', 'Mars'] },
};

export const relationOf = (planet: string, other: string): 'friend' | 'neutral' | 'enemy' =>
  RELATIONS[planet]?.friends.includes(other) ? 'friend' : RELATIONS[planet]?.enemies.includes(other) ? 'enemy' : 'neutral';

/** The house of a sign, counted from another sign, which is the first. */
export const houseFrom = (sign: number, from: number) => ((sign - from + 12) % 12) + 1;

export const NADIS = ['Adi', 'Madhya', 'Antya'];
/** The three nadis go up and down through the nakshatras: 1 2 3 3 2 1. */
export const nadiOf = (nakshatra: number) => [0, 1, 2, 2, 1, 0][nakshatra % 6];

export const TITHIS = ['Pratipada', 'Dwitiya', 'Tritiya', 'Chaturthi', 'Panchami', 'Shashthi', 'Saptami', 'Ashtami', 'Navami', 'Dashami', 'Ekadashi', 'Dwadashi', 'Trayodashi', 'Chaturdashi'];

/** From 1 (after new moon) to 30 (new moon). */
export const tithiName = (number: number) => (number === 15 ? 'Purnima' : number === 30 ? 'Amavasya' : TITHIS[(number - 1) % 15]);

/** Tithis on which nothing new is begun: the fourth, ninth and fourteenth ("empty hands") and new moon. */
export const isTithiAvoided = (number: number) => [4, 9, 14].includes(number % 15) || number === 30;

export const YOGAS = [
  'Vishkambha', 'Priti', 'Ayushman', 'Saubhagya', 'Shobhana', 'Atiganda', 'Sukarma', 'Dhriti', 'Shula',
  'Ganda', 'Vriddhi', 'Dhruva', 'Vyaghata', 'Harshana', 'Vajra', 'Siddhi', 'Vyatipata', 'Variyana',
  'Parigha', 'Shiva', 'Siddha', 'Sadhya', 'Shubha', 'Shukla', 'Brahma', 'Indra', 'Vaidhriti',
];

const KARANAS = ['Bava', 'Balava', 'Kaulava', 'Taitila', 'Gara', 'Vanija', 'Vishti'];
const LAST_KARANAS = ['Shakuni', 'Chatushpada', 'Naga'];

/** Half a tithi, 0..59. Seven take turns, except at new moon. */
export const karanaName = (half: number) => (half === 0 ? 'Kimstughna' : half > 56 ? LAST_KARANAS[half - 57] : KARANAS[(half - 1) % 7]);

export const WEEKDAYS = ['Ravivara', 'Somavara', 'Mangalavara', 'Budhavara', 'Guruvara', 'Shukravara', 'Shanivara'];
export const WEEKDAY_LORDS = ['Sun', 'Moon', 'Mars', 'Mercury', 'Jupiter', 'Venus', 'Saturn'];

/** Nakshatras under which things are begun. */
export const GOOD_NAKSHATRAS = ['Ashwini', 'Mrigashira', 'Punarvasu', 'Pushya', 'Hasta', 'Swati', 'Anuradha', 'Shravana', 'Shatabhisha', 'Uttara Bhadrapada', 'Revati'];
