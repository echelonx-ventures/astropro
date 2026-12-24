import { Prisma } from '@prisma/client';

/** Charged in whole units: the gateways take ¥500 as 500, not 50000. */
const ZERO_DECIMAL = new Set([
  'BIF', 'CLP', 'DJF', 'GNF', 'JPY', 'KMF', 'KRW', 'MGA', 'PYG', 'RWF', 'VND', 'VUV', 'XAF', 'XOF', 'XPF',
]);
/** Sent in hundredths, but the gateways refuse a fraction. */
const WHOLE_PRICE_ONLY = new Set(['HUF', 'ISK', 'TWD', 'UGX']);
const THREE_DECIMAL = new Set(['BHD', 'JOD', 'KWD', 'OMR', 'TND']);

/** Those that at least one of the gateways takes. Which of them a site uses is a setting. */
export const CURRENCIES = (
  'AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BHD BIF BMD BND BOB BRL BSD BWP BYN BZD CAD CDF CHF CLP CNY COP CRC CVE CZK DJF DKK DOP DZD EGP ' +
  'ETB EUR FJD FKP GBP GEL GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR ISK JMD JOD JPY KES KGS KHR KMF KRW KWD KYD KZT LAK LBP LKR LRD LSL MAD MDL ' +
  'MGA MKD MMK MNT MOP MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SEK SGD SHP SLE ' +
  'SOS SRD STN SZL THB TJS TND TOP TRY TTD TWD TZS UAH UGX USD UYU UZS VND VUV WST XAF XCD XOF XPF YER ZAR ZMW'
).split(' ');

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

/** The amount as a text with the decimals of its currency, such as "500 JPY". */
export const moneyText = (amount: Prisma.Decimal.Value, currency: string) => `${new Prisma.Decimal(amount).toFixed(priceDecimals(currency))} ${currency}`;

/** What is wrong with an amount that somebody typed in, or null. */
export function amountProblem(amount: number, currency: string): string | null {
  if (roundPrice(amount, currency).equals(amount)) return null;
  const decimals = priceDecimals(currency);
  return `An amount in ${currency} can have ${decimals ? `up to ${decimals}` : 'no'} decimals`;
}
