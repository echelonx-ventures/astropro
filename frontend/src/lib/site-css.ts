import type { Site } from '@/lib/api/site';
import { brandCss } from './brand-color';

/** Loaded in app/layout.tsx. */
const FONTS: Record<string, string> = {
  Inter: '--font-inter',
  Poppins: '--font-poppins',
  Nunito: '--font-nunito',
  Lora: '--font-lora',
  Merriweather: '--font-merriweather',
};
const CORNERS: Record<string, string> = { square: '0rem', rounded: '0.5rem', round: '1rem' };

/** What a site changes about globals.css. Only known names get into the page. */
export function siteCss(site: Pick<Site, 'color' | 'design'> | undefined): string {
  if (!site) return '';
  const { font, headingFont, corners } = site.design;
  const fontOf = (name: string) => `var(${FONTS[name] ?? FONTS.Inter})`;
  return `:root{--font-text:${fontOf(font)};--font-heading:${fontOf(headingFont)};--radius:${CORNERS[corners] ?? CORNERS.rounded}}${brandCss(site.color)}`;
}
