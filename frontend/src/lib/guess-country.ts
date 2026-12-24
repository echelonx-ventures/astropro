import { COUNTRIES } from './tenants';

type LocaleWithZones = Intl.Locale & { getTimeZones?: () => string[]; timeZones?: string[] };

/** Where the visitor probably is, by the time zone and then the language of the browser. They can correct it. */
export function guessCountry(timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone, language = globalThis.navigator?.language): string {
  const byZone = COUNTRIES.filter(({ code }) => {
    const locale = new Intl.Locale(`und-${code}`) as LocaleWithZones;
    return (locale.getTimeZones?.() ?? locale.timeZones ?? []).includes(timeZone);
  });
  const byLanguage = language ? new Intl.Locale(language).region : undefined;
  if (byZone.length === 1) return byZone[0].code;
  const found = byZone.length ? byZone.find(({ code }) => code === byLanguage) : COUNTRIES.find(({ code }) => code === byLanguage);
  return found?.code ?? '';
}
