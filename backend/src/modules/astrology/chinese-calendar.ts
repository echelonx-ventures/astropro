import { julianDay, positionOf, turn } from './sky';

const [SUN, MOON] = [0, 1];
/** The calendar goes by the days in China. */
const CHINA = 8 / 24;
const chinaDay = (jd: number) => Math.floor(jd + 0.5 + CHINA);
const endOfDay = (day: number) => day + 0.5 - CHINA;

const sun = (jd: number) => positionOf(jd, SUN).longitude;
const lead = (jd: number) => turn(positionOf(jd, MOON).longitude - sun(jd));

/** When something that lies `distance(jd)` days ahead, or behind, happens. */
function settle(jd: number, distance: (jd: number) => number): number {
  for (let i = 0; i < 8; i++) jd += distance(jd);
  return jd;
}

const near = (degrees: number) => turn(degrees + 180) - 180;
const newMoonNear = (jd: number) => settle(jd, (now) => (-near(lead(now)) / 360) * 29.530589);

/** The first day of the month (from new moon to new moon) that a day is in. */
function monthStart(day: number): number {
  const passed = lead(endOfDay(day)) / 360;
  const start = chinaDay(newMoonNear(endOfDay(day) - passed * 29.530589));
  return start > day ? monthStart(start - 20) : start;
}

/** The eleventh month is the one with the winter solstice. */
function eleventhMonth(year: number): number {
  const solstice = settle(julianDay(new Date(Date.UTC(year, 11, 21))), (now) => (near(270 - sun(now)) / 360) * 365.2422);
  return monthStart(chinaDay(solstice));
}

/** True if the Sun enters no new sign in the month that starts on that day: then it can be a leap month. */
function hasNoTerm(start: number): boolean {
  const next = monthStart(start + 32);
  return Math.floor(sun(endOfDay(start - 1)) / 30) === Math.floor(sun(endOfDay(next - 1)) / 30);
}

/** The moment when Chinese New Year begins in China, as a Julian day. */
export function chineseNewYear(year: number): number {
  const eleventh = eleventhMonth(year - 1);
  const twelfth = monthStart(eleventh + 32);
  const third = monthStart(twelfth + 32);
  // With thirteen months to the next winter one of them is a leap month: the first without a new sign.
  const isLeapYear = Math.round((eleventhMonth(year) - eleventh) / 29.530589) === 13;
  const isLeapBefore = isLeapYear && (hasNoTerm(twelfth) || hasNoTerm(third));
  const first = isLeapBefore ? monthStart(third + 32) : third;
  return endOfDay(first - 1);
}
