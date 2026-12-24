import { currencyName, priceStep } from './currencies';

it('names a currency, also one it does not know', () => {
  expect(currencyName('INR')).toBe('Indian Rupee (INR)');
  expect(currencyName('XQQ')).toBe('XQQ');
});

it('knows how exact a price can be', () => {
  expect(['EUR', 'KWD', 'JPY', 'ISK', 'HUF', 'UGX'].map(priceStep)).toEqual([0.01, 0.01, 1, 1, 1, 1]);
});
