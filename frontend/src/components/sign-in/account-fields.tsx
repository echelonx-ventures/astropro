'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CountrySelect, countryProblem } from '@/components/country-select';
import { guessCountry } from '@/lib/guess-country';
import { useSiteSettings } from '@/lib/hooks/use-site-settings';
import { useT } from '@/lib/i18n/use-t';

export const inputClass = 'h-10 w-full rounded-md border border-input bg-background px-3 text-base sm:text-sm';
export const submitClass = 'h-10 w-full rounded-md bg-primary text-sm font-medium text-primary-foreground disabled:opacity-50';

export function FormError({ children }: { children: string | null }) {
  if (!children) return null;
  return (
    <div role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
      {children}
    </div>
  );
}

export function NameFields() {
  const t = useT();
  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="space-y-2">
        <label htmlFor="firstName" className="text-sm font-medium">
          {t('First name')}
        </label>
        <input id="firstName" name="firstName" type="text" autoComplete="given-name" required className={inputClass} />
      </div>
      <div className="space-y-2">
        <label htmlFor="lastName" className="text-sm font-medium">
          {t('Last name')}
        </label>
        <input id="lastName" name="lastName" type="text" autoComplete="family-name" required className={inputClass} />
      </div>
    </div>
  );
}

export function EmailField() {
  const t = useT();
  return (
    <div className="space-y-2">
      <label htmlFor="email" className="text-sm font-medium">
        {t('Email')}
      </label>
      <input id="email" name="email" type="email" autoComplete="email" required className={inputClass} />
    </div>
  );
}

/** The country, and what everybody has to agree to before they get an account. */
export function CountryAndConsentFields() {
  const t = useT();
  const served = useSiteSettings()?.countries ?? [];
  const [country, setCountry] = useState('');
  const problem = country ? countryProblem(country, served, t) : null;

  // Only the browser knows it.
  useEffect(() => setCountry(guessCountry()), []);

  return (
    <>
      <div className="space-y-2">
        <label htmlFor="country" className="text-sm font-medium">
          {t('Country')}
        </label>
        <CountrySelect
          id="country"
          name="country"
          autoComplete="country"
          required
          className={inputClass}
          served={served}
          value={country}
          onChange={(e) => setCountry(e.target.value)}
          aria-describedby="country-help"
        />
        <p id="country-help" role="status" className="text-sm">
          {problem && t('{problem} You can still create an account.', { problem })}
        </p>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input name="consentTerms" type="checkbox" required className="mt-1" />
        <span>
          {t.rich('I am at least 18 years old and accept the <1>Terms of Service</1>', [<Link href="/terms" target="_blank" className="underline" />])}
        </span>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input name="consentPrivacy" type="checkbox" required className="mt-1" />
        <span>
          {t.rich('I accept the <1>Privacy Policy</1>', [<Link href="/privacy" target="_blank" className="underline" />])}
        </span>
      </label>
    </>
  );
}

/** What the fields above hold, with what only the browser knows. */
export function readAccount(form: FormData, language: string) {
  const text = (name: string) => String(form.get(name) ?? '').trim();
  return {
    firstName: text('firstName'),
    lastName: text('lastName'),
    country: text('country') || undefined,
    locale: language,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    consentTerms: form.has('consentTerms'),
    consentPrivacy: form.has('consentPrivacy'),
  };
}
