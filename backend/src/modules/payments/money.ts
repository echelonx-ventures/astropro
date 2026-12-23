import { Prisma } from '@prisma/client';

/** Charged in whole units: the gateways take ¥500 as 500, not 50000. */
const ZERO_DECIMAL = new Set([
  'BIF', 'CLP', 'DJF', 'GNF', 'JPY', 'KMF', 'KRW', 'MGA', 'PYG', 'RWF', 'VND', 'VUV', 'XAF', 'XOF', 'XPF',
]);
/** Sent in hundredths, but the gateways refuse a fraction. */
const WHOLE_PRICE_ONLY = new Set(['HUF', 'ISK', 'TWD', 'UGX']);
const THREE_DECIMAL = new Set(['BHD', 'JOD', 'KWD', 'OMR', 'TND']);

/** Number of decimal places a price in this currency may carry. */
export function priceDecimals(currency: string): number {
  const code = currency.toUpperCase();
  return ZERO_DECIMAL.has(code) || WHOLE_PRICE_ONLY.has(code) ? 0 : 2;
}

export function roundPrice(amount: Prisma.Decimal.Value, currency: string): Prisma.Decimal {
  return new Prisma.Decimal(amount).toDecimalPlaces(priceDecimals(currency), Prisma.Decimal.ROUND_HALF_UP);
}

function minorPerMajor(currency: string): number {
  const code = currency.toUpperCase();
  if (ZERO_DECIMAL.has(code)) return 1;
  return THREE_DECIMAL.has(code) ? 1000 : 100;
}

/** 12.50 USD -> 1250, 500 JPY -> 500. The unit Stripe and Razorpay use. */
export function toMinorUnits(amount: Prisma.Decimal.Value, currency: string): number {
  return roundPrice(amount, currency).times(minorPerMajor(currency)).toNumber();
}

export function fromMinorUnits(minor: number, currency: string): Prisma.Decimal {
  return new Prisma.Decimal(minor).div(minorPerMajor(currency));
}
