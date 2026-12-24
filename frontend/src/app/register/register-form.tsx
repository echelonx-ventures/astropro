'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/components/providers/auth-provider';
import { CountryAndConsentFields, EmailField, FormError, inputClass, NameFields, readAccount, submitClass } from '@/components/sign-in/account-fields';
import { WaysToSignIn } from '@/components/sign-in/ways-to-sign-in';
import { useSiteSettings } from '@/lib/hooks/use-site-settings';
import { homePathForRole, safeCallbackUrl } from '@/lib/constants/roles';
import { useT } from '@/lib/i18n/use-t';

/** Same rule as the API's RegisterDto. */
const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&]).{8,}$/;

export function RegisterForm() {
  const t = useT();
  const router = useRouter();
  const callbackUrl = safeCallbackUrl(useSearchParams().get('callbackUrl'));
  const { register } = useAuth();
  const signIn = useSiteSettings()?.signIn;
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
        ...readAccount(form, t.language),
        email: text('email').trim(),
        password: text('password'),
      });
      router.replace(callbackUrl ?? homePathForRole('USER'));
      router.refresh();
    } catch (err) {
      setError(t.message(err instanceof Error ? err.message : 'Registration failed'));
    } finally {
      setLoading(false);
    }
  };

  const isClosed = signIn && !signIn.registration;
  const passwordForm = (
    /* method="post" keeps the password out of the address bar if the form
        is submitted before the page's script has loaded. */
    <form className="space-y-4" method="post" onSubmit={handleSubmit}>
      <FormError>{error}</FormError>
      <NameFields />
      <EmailField />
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
      <CountryAndConsentFields />
      <button
        type="submit"
        disabled={loading}
        className={submitClass}
      >
        {loading ? t('Creating account…') : t('Create account')}
      </button>
    </form>
  );

  return (
    <>
      {isClosed && (
        <p role="status" className="rounded-md border p-3 text-sm">
          {signIn.byInvitation
            ? t('New accounts are by invitation only. Use the email address that your invitation was sent to.')
            : t('New accounts cannot be created here at the moment')}
        </p>
      )}
      {(!isClosed || signIn.byInvitation) && <WaysToSignIn target={callbackUrl} password={passwordForm} />}

      <p className="text-center text-sm text-muted-foreground">
        {t.rich('Already have an account? <1>Sign in</1>', [<Link
          href={callbackUrl ? `/login?callbackUrl=${encodeURIComponent(callbackUrl)}` : '/login'}
          className="underline" />])}
      </p>
    </>
  );
}
