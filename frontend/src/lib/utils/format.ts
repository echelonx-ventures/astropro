import { SOURCE_LANGUAGE } from '@/lib/i18n/translate';

/**
 * How this page writes dates and amounts: in its language, and as in the
 * country of the browser where that speaks it (en-IN rather than en).
 */
function pageLocale(): string {
  if (typeof document === 'undefined') return SOURCE_LANGUAGE;
  const language = document.documentElement.lang || SOURCE_LANGUAGE;
  return navigator.languages?.find((item) => item.split('-')[0] === language.split('-')[0]) ?? language;
}

const dates = new Map<string, Intl.DateTimeFormat>();
function write(value: string | Date, options: Intl.DateTimeFormatOptions): string {
  const locale = pageLocale();
  const key = locale + JSON.stringify(options);
  if (!dates.has(key)) dates.set(key, new Intl.DateTimeFormat(locale, options));
  return dates.get(key)!.format(new Date(value));
}

export function formatMoney(amount: number | string, currency: string): string {
  return new Intl.NumberFormat(pageLocale(), { style: 'currency', currency }).format(Number(amount));
}

/** 24 Dec 2026 */
export const formatDate = (value: string | Date) => write(value, { dateStyle: 'medium' });
export const formatTime = (value: string | Date) => write(value, { timeStyle: 'short' });
export const formatDateTime = (value: string | Date) => write(value, { dateStyle: 'medium', timeStyle: 'short' });
/** Thursday, 24 December 2026 at 5:30 pm */
export const formatLongDateTime = (value: string | Date) => write(value, { dateStyle: 'full', timeStyle: 'short' });
/** Thursday 24 Dec */
export const formatWeekday = (value: string | Date) => write(value, { weekday: 'long', month: 'short', day: 'numeric' });

const UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [['year', 31_536_000], ['month', 2_592_000], ['week', 604_800], ['day', 86_400], ['hour', 3_600], ['minute', 60]];
/** 5 minutes ago */
export function formatAgo(value: string | Date): string {
  const seconds = (new Date(value).getTime() - Date.now()) / 1000;
  const [unit, size] = UNITS.find(([, length]) => Math.abs(seconds) >= length) ?? ['minute', 60];
  return new Intl.RelativeTimeFormat(pageLocale(), { numeric: 'auto' }).format(Math.round(seconds / size), unit);
}

/** NO_SHOW -> No show */
export function humanize(value: string): string {
  const text = value.replace(/_/g, ' ').toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : 'Please try again.';
}

/** Turns filters into a query string, leaving out the empty ones. */
export function toQuery(filters: object): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  }
  const query = params.toString();
  return query ? `?${query}` : '';
}

export function saveFile(content: BlobPart, type: string, filename: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
