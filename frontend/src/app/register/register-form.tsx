'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/components/providers/auth-provider';
import { CountrySelect, countryProblem } from '@/components/country-select';
import { guessCountry } from '@/lib/guess-country';
import { useSiteSettings } from '@/lib/hooks/use-site-settings';
import { homePathForRole, safeCallbackUrl } from '@/lib/constants/roles';
import { useT } from '@/lib/i18n/use-t';

const inputClass = 'h-10 w-full rounded-md border border-input bg-background px-3 text-base sm:text-sm';

/** Same rule as the API's RegisterDto. */
const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&]).{8,}$/;

export function RegisterForm() {
  const t = useT();
  const router = useRouter();
  const callbackUrl = safeCallbackUrl(useSearchParams().get('callbackUrl'));
  const { register } = useAuth();
  const served = useSiteSettings()?.countries ?? [];
  const [country, setCountry] = useState('');
  const problem = country ? countryProblem(country, served, t) : null;

  // Only the browser knows it.
  useEffect(() => setCountry(guessCountry()), []);

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '');
    setError(null);

    if (!PASSWORD_RULE.test(text('password'))) {
      setError(t('Use at least 8 characters with an uppercase letter, a lowercase letter, a number and one of @$!%*?&.'));
      return;
    }

    setLoading(true);
    try {
      await register({
        firstName: text('firstName').trim(),
        lastName: text('lastName').trim(),
        email: text('email').trim(),
        password: text('password'),
        country: text('country') || undefined,
        locale: t.language,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        consentTerms: form.has('consentTerms'),
        consentPrivacy: form.has('consentPrivacy'),
      });
      router.replace(callbackUrl ?? homePathForRole('USER'));
      router.refresh();
    } catch (err) {
      setError(t.message(err instanceof Error ? err.message : 'Registration failed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* method="post" keeps the password out of the address bar if the form
          is submitted before the page's script has loaded. */}
      <form className="space-y-4" method="post" onSubmit={handleSubmit}>
        {error && (
          <div role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </div>
        )}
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
        <div className="space-y-2">
          <label htmlFor="email" className="text-sm font-medium">
            {t('Email')}
          </label>
          <input id="email" name="email" type="email" autoComplete="email" required className={inputClass} />
        </div>
        <div className="space-y-2">
          <label htmlFor="password" className="text-sm font-medium">
            {t('Password')}
          </label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            aria-describedby="password-help"
            className={inputClass}
          />
          <p id="password-help" className="text-xs text-muted-foreground">
            {t('At least 8 characters, with upper and lower case letters, a number and one of @$!%*?&')}
          </p>
        </div>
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
        <button
          type="submit"
          disabled={loading}
          className="h-10 w-full rounded-md bg-primary text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          {loading ? t('Creating account…') : t('Create account')}
        </button>
      </form>

      <p className="text-center text-sm text-muted-foreground">
        {t.rich('Already have an account? <1>Sign in</1>', [<Link
          href={callbackUrl ? `/login?callbackUrl=${encodeURIComponent(callbackUrl)}` : '/login'}
          className="underline" />])}
      </p>
    </>
  );
}
