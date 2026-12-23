/** Milliseconds `timezone` is ahead of UTC at the given instant. */
function offsetAt(instant: number, timezone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const wall = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return wall - Math.floor(instant / 1000) * 1000;
}

/** The instant at which clocks in `timezone` show `date` (YYYY-MM-DD) plus `minutes` after midnight. */
export function zonedTimeToUtc(date: string, minutes: number, timezone: string): Date {
  const wall = Date.parse(`${date}T00:00:00Z`) + minutes * 60000;
  const guess = wall - offsetAt(wall, timezone);
  // Second pass settles times close to a daylight-saving change.
  return new Date(wall - offsetAt(guess, timezone));
}

/** The calendar date (YYYY-MM-DD) in `timezone` at the given instant. */
export function zonedDate(instant: Date, timezone: string): string {
  return new Date(instant.getTime() + offsetAt(instant.getTime(), timezone)).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
}

export function safeTimezone(timezone: string | null | undefined): string {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone || 'UTC' });
    return timezone || 'UTC';
  } catch {
    return 'UTC';
  }
}
