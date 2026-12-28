import { mark } from '@/lib/i18n/translate';

/** Names that the API uses, so that they can be translated: show them with t(). */

/** The nine of Indian astrology, with the short form for drawn charts. */
export const GRAHA_SHORT: Record<string, string> = {
  [mark('Sun')]: mark('Su'), [mark('Moon')]: mark('Mo'), [mark('Mars')]: mark('Ma'), [mark('Mercury')]: mark('Me'), [mark('Jupiter')]: mark('Ju'),
  [mark('Venus')]: mark('Ve'), [mark('Saturn')]: mark('Sa'), [mark('Rahu')]: mark('Ra'), [mark('Ketu')]: mark('Ke'),
};

/** Only in Western charts */
export const OUTER_PLANETS = [mark('Uranus'), mark('Neptune'), mark('Pluto')];

/** From Aries on. */
export const VEDIC_SIGNS: string[] = [
  mark('Mesha'), mark('Vrishabha'), mark('Mithuna'), mark('Karka'), mark('Simha'), mark('Kanya'),
  mark('Tula'), mark('Vrishchika'), mark('Dhanu'), mark('Makara'), mark('Kumbha'), mark('Meena'),
];
export const WESTERN_SIGNS: string[] = [
  mark('Aries'), mark('Taurus'), mark('Gemini'), mark('Cancer'), mark('Leo'), mark('Virgo'),
  mark('Libra'), mark('Scorpio'), mark('Sagittarius'), mark('Capricorn'), mark('Aquarius'), mark('Pisces'),
];

export const NAKSHATRAS = [
  mark('Ashwini'), mark('Bharani'), mark('Krittika'), mark('Rohini'), mark('Mrigashira'), mark('Ardra'), mark('Punarvasu'), mark('Pushya'), mark('Ashlesha'),
  mark('Magha'), mark('Purva Phalguni'), mark('Uttara Phalguni'), mark('Hasta'), mark('Chitra'), mark('Swati'), mark('Vishakha'), mark('Anuradha'), mark('Jyeshtha'),
  mark('Mula'), mark('Purva Ashadha'), mark('Uttara Ashadha'), mark('Shravana'), mark('Dhanishta'), mark('Shatabhisha'), mark('Purva Bhadrapada'), mark('Uttara Bhadrapada'), mark('Revati'),
];

export const BAZI_WORDS = [
  mark('Wood'), mark('Fire'), mark('Earth'), mark('Metal'), mark('Water'), mark('Yin'), mark('Yang'),
  mark('Rat'), mark('Ox'), mark('Tiger'), mark('Rabbit'), mark('Dragon'), mark('Snake'), mark('Horse'), mark('Goat'), mark('Monkey'), mark('Rooster'), mark('Dog'), mark('Pig'),
];
