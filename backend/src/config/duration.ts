const UNITS = { s: 1, m: 60, h: 3600, d: 86_400 };

/** Seconds in a time such as 15m or 30d. A typing mistake stops the start instead of being ignored. */
export function secondsFromEnv(name: string, fallback: string): number {
  const text = (process.env[name] || fallback).trim();
  const [, amount, unit] = /^(\d+)\s*([smhd])$/.exec(text) ?? [];
  const seconds = Number(amount) * UNITS[unit as keyof typeof UNITS];
  if (!seconds) throw new Error(`${name} is "${text}". Use a number with s, m, h or d, such as ${fallback}.`);
  return seconds;
}
