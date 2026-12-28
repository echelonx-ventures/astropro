/** The sixteen divisional charts of Parashara (shodashavarga). */
export const SHODASHAVARGA = ['D1', 'D2', 'D3', 'D4', 'D7', 'D9', 'D10', 'D12', 'D16', 'D20', 'D24', 'D27', 'D30', 'D40', 'D45', 'D60'] as const;
export type Varga = (typeof SHODASHAVARGA)[number];

const [ARIES, TAURUS, GEMINI, CANCER, LEO, VIRGO, LIBRA, SCORPIO, SAGITTARIUS, CAPRICORN, AQUARIUS, PISCES] = Array.from({ length: 12 }, (_, sign) => sign);

/** D30 has parts of different size: up to this degree, this sign. */
const TRIMSHAMSHA = {
  odd: [[5, ARIES], [10, AQUARIUS], [18, SAGITTARIUS], [25, GEMINI], [30, LIBRA]],
  even: [[5, TAURUS], [12, VIRGO], [20, PISCES], [25, CAPRICORN], [30, SCORPIO]],
};

/** The sign (0 is Aries) that a longitude of the Indian zodiac falls into. */
export function vargaSign(longitude: number, varga: Varga): number {
  const sign = Math.floor(longitude / 30) % 12;
  const degree = longitude % 30;
  const isOdd = sign % 2 === 0; // Aries is the first
  const quality = sign % 3; // movable, fixed, dual
  const parts = Number(varga.slice(1));
  const part = Math.min(Math.floor((degree * parts) / 30), parts - 1);
  const from = (first: number, step = 1) => (first + part * step) % 12;

  switch (varga) {
    case 'D1':
      return sign;
    case 'D2':
      return (part === 0) === isOdd ? LEO : CANCER;
    case 'D3':
      return from(sign, 4);
    case 'D4':
      return from(sign, 3);
    case 'D7':
      return from(isOdd ? sign : sign + 6);
    case 'D9':
      return from(sign * 9);
    case 'D10':
      return from(isOdd ? sign : sign + 8);
    case 'D12':
    case 'D60':
      return from(sign);
    case 'D16':
    case 'D45':
      return from([ARIES, LEO, SAGITTARIUS][quality]);
    case 'D20':
      return from([ARIES, SAGITTARIUS, LEO][quality]);
    case 'D24':
      return from(isOdd ? LEO : CANCER);
    case 'D27':
      return from([ARIES, CANCER, LIBRA, CAPRICORN][sign % 4]);
    case 'D30':
      return TRIMSHAMSHA[isOdd ? 'odd' : 'even'].find(([end]) => degree < end)![1];
    case 'D40':
      return from(isOdd ? ARIES : LIBRA);
  }
}
