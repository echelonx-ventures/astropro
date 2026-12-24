const names = new Intl.DisplayNames(['en'], { type: 'currency', fallback: 'none' });

/** "Indian Rupee (INR)" */
export const currencyName = (code: string) => {
  const name = names.of(code);
  return name ? `${name} (${code})` : code;
};

/** The smallest step of a price: 1 for yen, 0.01 for euros. Payment services take no more than two decimals. */
export function priceStep(currency: string): number {
  const { maximumFractionDigits = 2 } = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions();
  return maximumFractionDigits === 0 || WHOLE_ONLY.has(currency) ? 1 : 0.01;
}

/** Have cents by name, but payment services refuse them. See money.ts of the API. */
const WHOLE_ONLY = new Set(['HUF', 'TWD', 'MGA']);
