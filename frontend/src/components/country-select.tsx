'use client';

import { useEffect, useState } from 'react';
import { COUNTRIES } from '@/lib/tenants';
import type { T } from '@/lib/i18n/translate';
import { useT } from '@/lib/i18n/use-t';

/** The countries of the site come first; the others can be chosen too, as people also live where it does not work yet. */
export function CountrySelect({ served, ...select }: { served: string[] } & React.SelectHTMLAttributes<HTMLSelectElement>) {
  const t = useT();
  // Servers and browsers do not name all countries alike, so only the browser fills the list.
  const [isReady, setIsReady] = useState(false);
  useEffect(() => setIsReady(true), []);
  const names = new Intl.DisplayNames([t.language], { type: 'region' });
  const nameOf = (code: string) => names.of(code) ?? code;
  const others = COUNTRIES.filter(({ code }) => !served.includes(code))
    .map(({ code }) => ({ code, name: nameOf(code) }))
    .sort((a, b) => a.name.localeCompare(b.name, t.language));
  const options = others.map(({ code, name }) => (
    <option key={code} value={code}>
      {name}
    </option>
  ));
  return (
    <select {...select}>
      <option value="">{t('Choose your country')}</option>
      {!isReady ? null : served.length > 0 ? (
        <>
          <optgroup label={t('Bookings are possible')}>
            {served
              .map((code) => ({ code, name: nameOf(code) }))
              .sort((a, b) => a.name.localeCompare(b.name))
              .map(({ code, name }) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
          </optgroup>
          <optgroup label={t('Not yet')}>{options}</optgroup>
        </>
      ) : (
        options
      )}
    </select>
  );
}

/** Why somebody from here cannot book, or null. */
export function countryProblem(country: string | null, served: string[], t: T): string | null {
  if (!served.length || (country && served.includes(country))) return null;
  const name = country && new Intl.DisplayNames([t.language], { type: 'region' }).of(country);
  return name ? t('Bookings are not possible from {country} at the moment.', { country: name }) : t('Choose your country in your settings to book.');
}
