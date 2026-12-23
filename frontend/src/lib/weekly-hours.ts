import type { AvailabilityWindow } from './api/types';

export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** What is wrong with the hours, or null. Times are HH:MM, so they compare as text. */
export function weeklyHoursProblem(windows: AvailabilityWindow[]): string | null {
  for (const [day, name] of DAYS.entries()) {
    const hours = windows
      .filter((window) => window.dayOfWeek === day)
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
    for (const [i, { startTime, endTime }] of hours.entries()) {
      if (!startTime || !endTime) return `${name}: fill in both times`;
      if (endTime <= startTime) return `${name}: the end must be after the start`;
      if (i > 0 && startTime < hours[i - 1].endTime) return `${name}: the hours overlap`;
    }
  }
  return null;
}

/** Every timezone the browser knows, with the given one always in it. */
export function timezones(current: string): string[] {
  const known = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
  return [...new Set([current, 'UTC', ...known])].sort();
}
