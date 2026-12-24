'use client';

import { useEffect, useState } from 'react';
import { COUNTRIES, countryName } from '@/lib/tenants';

/** The countries of the site come first; the others can be chosen too, as people also live where it does not work yet. */
export function CountrySelect({ served, ...select }: { served: string[] } & React.SelectHTMLAttributes<HTMLSelectElement>) {
  // Servers and browsers do not name all countries alike, so only the browser fills the list.
  const [isReady, setIsReady] = useState(false);
  useEffect(() => setIsReady(true), []);
  const others = COUNTRIES.filter(({ code }) => !served.includes(code));
  const options = others.map(({ code, name }) => (
    <option key={code} value={code}>
      {name}
    </option>
  ));
  return (
    <select {...select}>
      <option value="">Choose your country</option>
      {!isReady ? null : served.length > 0 ? (
        <>
          <optgroup label="Bookings are possible">
            {served
              .map((code) => ({ code, name: countryName(code) }))
              .sort((a, b) => a.name.localeCompare(b.name))
              .map(({ code, name }) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
          </optgroup>
          <optgroup label="Not yet">{options}</optgroup>
        </>
      ) : (
        options
      )}
    </select>
  );
}

/** Why somebody from here cannot book, or null. */
export function countryProblem(country: string | null, served: string[]): string | null {
  if (!served.length || (country && served.includes(country))) return null;
  return country ? `Bookings are not possible from ${countryName(country)} at the moment.` : 'Choose your country in your settings to book.';
}
