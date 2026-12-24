const COUNTRY_NAMES = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });

/** Whether it is an official two-letter code, such as IN. */
export const isCountry = (code: string) => /^[A-Z]{2}$/.test(code) && COUNTRY_NAMES.of(code) !== undefined;
export const countryName = (code: string) => (isCountry(code) ? COUNTRY_NAMES.of(code)! : code);
