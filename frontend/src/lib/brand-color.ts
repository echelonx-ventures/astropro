type Rgb = [number, number, number];

const toRgb = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as Rgb;

/** How bright a colour looks, from 0 to 1, as the accessibility rules (WCAG) define it. */
function brightness(rgb: Rgb): number {
  const [r, g, b] = rgb.map((value) => value / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: Rgb, b: Rgb): number {
  const [light, dark] = [brightness(a), brightness(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** As globals.css writes colours: "222.2 47.4% 11.2%". */
function toHsl(rgb: Rgb): string {
  const [r, g, b] = rgb.map((value) => value / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const range = max - min;
  const lightness = (max + min) / 2;
  const saturation = range === 0 ? 0 : range / (1 - Math.abs(2 * lightness - 1));
  let hue = 0;
  if (range > 0) hue = max === r ? ((g - b) / range + 6) % 6 : max === g ? (b - r) / range + 2 : (r - g) / range + 4;
  return `${(hue * 60).toFixed(1)} ${(saturation * 100).toFixed(1)}% ${(lightness * 100).toFixed(1)}%`;
}

const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];
const INK: Rgb = [2, 8, 23];
const READABLE = 4.5;

/** The same colour, moved towards black or white until text in it can be read on the background. */
export function readableOn(background: Rgb, color: Rgb): Rgb {
  const target = brightness(background) > 0.5 ? BLACK : WHITE;
  let result = color;
  for (let step = 1; contrast(result, background) < READABLE && step <= 50; step++) {
    result = color.map((value, i) => Math.round(value + ((target[i] - value) * step) / 50)) as Rgb;
  }
  return result;
}

/** Replaces the main colour of globals.css in light and dark mode. Empty without a valid colour. */
export function brandCss(hex: string | null | undefined): string {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return '';
  const rule = (selector: string, background: Rgb) => {
    const primary = readableOn(background, toRgb(hex));
    const text = contrast(primary, WHITE) >= contrast(primary, INK) ? WHITE : INK;
    return `${selector}{--primary:${toHsl(primary)};--primary-foreground:${toHsl(text)};--ring:${toHsl(primary)}}`;
  };
  return rule(':root', WHITE) + rule('.dark', INK);
}
