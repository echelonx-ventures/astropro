import * as path from 'path';
import * as swe from 'swisseph';
import type { AstrologySettings } from './astrology-config.service';

/** What all engines ask Swiss Ephemeris for, so that they cannot disagree. */

export interface GeoPosition {
  latitude: number; // north positive
  longitude: number; // east positive
}

swe.swe_set_ephe_path(path.join(path.dirname(require.resolve('swisseph/package.json')), 'ephe'));

const FLAGS = swe.SEFLG_SWIEPH | swe.SEFLG_SPEED;

const SIDEREAL_MODES: Record<Exclude<AstrologySettings['ayanamsa'], 'None'>, number> = {
  Lahiri: swe.SE_SIDM_LAHIRI,
  Raman: swe.SE_SIDM_RAMAN,
  Fagan: swe.SE_SIDM_FAGAN_BRADLEY,
  Krishnamurti: swe.SE_SIDM_KRISHNAMURTI,
};

export const DEGREES = 360;
/** Always from 0 up to 360. */
export const turn = (degrees: number) => ((degrees % DEGREES) + DEGREES) % DEGREES;

export const julianDay = (at: Date) => at.getTime() / 86_400_000 + 2440587.5;
export const dateOf = (jd: number) => new Date(Math.round((jd - 2440587.5) * 86_400_000));

function check<T extends object>(result: T | { error: string }): T {
  if ('error' in result) throw new Error(`Swiss Ephemeris: ${result.error}`);
  return result as T;
}

/** How far the zodiac of India is behind the western one at that moment. */
export function ayanamsaAt(jd: number, name: AstrologySettings['ayanamsa']): number {
  if (name === 'None') return 0;
  (swe.swe_set_sid_mode as (mode: number, t0: number, ayanT0: number) => void)(SIDEREAL_MODES[name], 0, 0);
  // Positions of planets include the nodding of the Earth's axis (nutation), so this has to as well.
  // Swiss Ephemeris returns it in the third place, which this package calls distance.
  const { distance: nutation } = check(swe.swe_calc_ut(jd, swe.SE_ECL_NUT, 0) as unknown as Position);
  return swe.swe_get_ayanamsa_ut(jd) + nutation;
}

export interface Position {
  longitude: number;
  latitude: number;
  distance: number;
  longitudeSpeed: number;
}

/** Seen in the tropical zodiac. */
export function positionOf(jd: number, planet: number): Position {
  return check(swe.swe_calc_ut(jd, planet, FLAGS) as unknown as Position);
}

export const nodeOf = (setting: AstrologySettings['lunarNode']) => (setting === 'Mean' ? swe.SE_MEAN_NODE : swe.SE_TRUE_NODE);

export interface Angles {
  cusps: number[];
  ascendant: number;
  mc: number;
}

export function anglesAt(jd: number, geo: GeoPosition, houseSystem: AstrologySettings['houseSystem']): Angles {
  const ask = (system: string) => swe.swe_houses_ex(jd, 0, geo.latitude, geo.longitude, system) as unknown as { error: string } | { house: number[]; ascendant: number; mc: number };
  let result = ask(houseSystem);
  // Placidus and Koch do not exist near the poles. Swiss Ephemeris recommends Porphyry there.
  if ('error' in result) result = ask('O');
  const { house, ascendant, mc } = check(result);
  return { cusps: house, ascendant, mc };
}

/** The next time that Sun or Moon rise or set after a moment, or null if they do not within a day (far north or south). */
export function nextRiseOrSet(after: number, planet: 'Sun' | 'Moon', event: 'rise' | 'set', geo: GeoPosition): number | null {
  const result = swe.swe_rise_trans(
    after,
    planet === 'Sun' ? swe.SE_SUN : swe.SE_MOON,
    '',
    swe.SEFLG_SWIEPH,
    event === 'rise' ? swe.SE_CALC_RISE : swe.SE_CALC_SET,
    geo.longitude,
    geo.latitude,
    0,
    1013.25,
    15,
  ) as unknown as { transitTime?: number; error?: string };
  // The Moon can skip a day: it rises about 50 minutes later every day.
  return result.transitTime && result.transitTime > after && result.transitTime - after < 1 ? result.transitTime : null;
}

/** When a growing angle reaches its next multiple of `step` degrees, such as the end of a tithi. */
export function nextMultiple(from: number, step: number, angleAt: (jd: number) => number): number {
  const start = angleAt(from);
  const goal = (Math.floor(start / step) + 1) * step;
  const passed = (jd: number) => turn(angleAt(jd) - start) >= goal - start;
  let [low, high] = [from, from];
  while (!passed(high)) high += 0.125;
  low = Math.max(from, high - 0.125);
  while (high - low > 1 / 86_400) {
    const middle = (low + high) / 2;
    if (passed(middle)) high = middle;
    else low = middle;
  }
  return high;
}
