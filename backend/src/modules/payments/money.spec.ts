import { fromMinorUnits, roundPrice, toMinorUnits } from './money';

describe('money', () => {
  it.each([
    ['12.50', 'USD', 1250],
    ['0.29', 'usd', 29], // 0.29 * 100 is 28.999… in floating point
    ['500', 'JPY', 500],
    ['1.5', 'KWD', 1500],
    ['100', 'UGX', 10000],
  ])('%s %s is %d minor units, and back', (amount, currency, minor) => {
    expect(toMinorUnits(amount, currency)).toBe(minor);
    expect(fromMinorUnits(minor, currency).toString()).toBe(Number(amount).toString());
  });

  it('drops the fraction where the currency has none', () => {
    expect(roundPrice('99.50', 'JPY').toString()).toBe('100');
    expect(roundPrice('99.505', 'USD').toString()).toBe('99.51');
  });
});
