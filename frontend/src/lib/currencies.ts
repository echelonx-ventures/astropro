import { SOURCE_LANGUAGE } from '@/lib/i18n/translate';

const names = new Map<string, Intl.DisplayNames>();

/** "Indian Rupee (INR)" */
export const currencyName = (code: string, language: string = SOURCE_LANGUAGE) => {
  if (!names.has(language)) names.set(language, new Intl.DisplayNames([language], { type: 'currency', fallback: 'none' }));
  const name = names.get(language)!.of(code);
  return name ? `${name} (${code})` : code;
};

/** The smallest step of a price: 1 for yen, 0.01 for euros. Payment services take no more than two decimals. */
export function priceStep(currency: string): number {
  const { maximumFractionDigits = 2 } = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions();
  return maximumFractionDigits === 0 || WHOLE_ONLY.has(currency) ? 1 : 0.01;
}

/** Have cents by name, but payment services refuse them. See money.ts of the API. */
const WHOLE_ONLY = new Set(['HUF', 'TWD', 'MGA']);
