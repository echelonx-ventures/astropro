/** Remembers what a visitor chose. */
export const LANGUAGE_COOKIE = 'language';
/** The middleware tells the page which language its address starts with, and the address without it. */
export const LANGUAGE_HEADER = 'x-page-language';
export const PATH_HEADER = 'x-page-path';

/** "/hi/about" is "/about" in Hindi. No page of ours has a name of two letters. */
export function splitPath(path: string): { language: string | null; path: string } {
  const match = /^\/((?:[a-z]{2}|fil|mai)(?:-[A-Z]{2})?)(?=\/|$)/.exec(path);
  return match ? { language: match[1], path: path.slice(match[0].length) || '/' } : { language: null, path };
}

/** The first choice that the site offers, then the browser's, then the default of the site. */
export function chooseLanguage(offered: string[], choices: Array<string | null | undefined>, accepted?: string | null): string {
  const chosen = choices.find((choice) => choice && offered.includes(choice));
  if (chosen) return chosen;
  const wanted = (accepted ?? '')
    .split(',')
    .map((part) => {
      const [code, ...rest] = part.trim().split(';');
      const quality = rest.map((item) => /^\s*q=([\d.]+)/.exec(item)?.[1]).find(Boolean);
      return { code, quality: quality ? Number(quality) : 1 };
    })
    .filter(({ code, quality }) => code && quality > 0)
    .sort((a, b) => b.quality - a.quality);
  for (const { code } of wanted) {
    const found = offered.find((item) => item.toLowerCase() === code.toLowerCase()) ?? offered.find((item) => item.split('-')[0] === code.split('-')[0].toLowerCase());
    if (found) return found;
  }
  return offered[0];
}

const FROM_THE_RIGHT = new Set(['ar', 'fa', 'he', 'ps', 'sd', 'ur']);
export const directionOf = (language: string) => (FROM_THE_RIGHT.has(language.split('-')[0]) ? 'rtl' : 'ltr');

/** "हिन्दी": people look for their language by its own name. */
export function ownName(language: string): string {
  const name = new Intl.DisplayNames([language], { type: 'language' }).of(language) ?? language;
  return name.charAt(0).toLocaleUpperCase(language) + name.slice(1);
}
