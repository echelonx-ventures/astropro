'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { authApi } from '@/lib/api/auth';
import { homePathForRole, safeCallbackUrl } from '@/lib/constants/roles';
import { useAuth } from '@/components/providers/auth-provider';
import { useSiteSettings } from '@/lib/hooks/use-site-settings';
import { mark } from '@/lib/i18n/translate';
import { useT } from '@/lib/i18n/use-t';
import { LanguageSwitch } from '@/components/language-switch';
import { FormError } from '@/components/sign-in/account-fields';
import type { CodeStep } from '@/components/sign-in/code-sign-in';
import { WaysToSignIn } from '@/components/sign-in/ways-to-sign-in';

const OAUTH_ERRORS: Record<string, string> = {
  oauth_failed: mark('Google sign-in did not complete. Please try again or choose another way.'),
  oauth_unavailable: mark('Google sign-in is not available. Please choose another way.'),
  oauth_unverified: mark('Google has not verified your email address, so it cannot be used to sign in.'),
  oauth_link_required:
    mark('You already have an account with this email. Sign in to it in another way first, then connect Google in Settings.'),
  registration_closed: mark('New accounts cannot be created here at the moment'),
  account_inactive: mark('This account is not active. Please contact support.'),
};

function LoginForm() {
  const t = useT();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refreshUser } = useAuth();
  const signIn = useSiteSettings()?.signIn;
  const callbackUrl = safeCallbackUrl(searchParams.get('callbackUrl'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [needsTwoFactor, setNeedsTwoFactor] = useState(false);
  const [error, setError] = useState<string | null>(OAUTH_ERRORS[searchParams.get('error') ?? ''] ?? null);
  const [loading, setLoading] = useState(false);
  /** Of signing in with a code. */
  const [step, setStep] = useState<CodeStep>('address');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const result = await authApi.login(email, password, needsTwoFactor ? twoFactorCode.trim() : undefined);

      if (result.requiresTwoFactor) {
        setNeedsTwoFactor(true);
        setTwoFactorCode('');
        return;
      }

      await refreshUser();
      const target = callbackUrl ?? homePathForRole(result.user?.role);
      router.replace(target);
      router.refresh();
    } catch (err) {
      setError(t.message(err instanceof Error ? err.message : 'Login failed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm space-y-6">
        <LanguageSwitch className="flex justify-end" />
        <div className="space-y-2 text-center">
          <h1 className="text-2xl font-semibold">
            {step === 'details' ? t('Create your account') : needsTwoFactor ? t('Two-factor verification') : t('Welcome back')}
          </h1>
          {step !== 'details' && (
            <p className="text-sm text-muted-foreground">
              {needsTwoFactor
                ? t('Enter the 6-digit code from your authenticator app, or one of your backup codes.')
                : t('Sign in to manage your appointments and consultations.')}
            </p>
          )}
        </div>

        <FormError>{error && t.message(error)}</FormError>

        <WaysToSignIn
          target={callbackUrl}
          isBusy={needsTwoFactor}
          onStep={setStep}
          password={
            <form className="space-y-4" onSubmit={handleSubmit}>
              {needsTwoFactor ? (
                <div className="space-y-2">
                  <label htmlFor="twoFactorCode" className="text-sm font-medium">
                    {t('Verification code')}
                  </label>
                  <input
                    id="twoFactorCode"
                    name="twoFactorCode"
                    autoComplete="one-time-code"
                    autoFocus
                    required
                    maxLength={16}
                    value={twoFactorCode}
                    onChange={(e) => setTwoFactorCode(e.target.value)}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-base tracking-widest sm:text-sm"
                  />
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    <label htmlFor="email" className="text-sm font-medium">
                      {t('Email')}
                    </label>
                    <input
                      id="email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="h-10 w-full rounded-md border border-input bg-background px-3 text-base sm:text-sm"
                    />
                  </div>
                  <div className="space-y-2">
                    <label htmlFor="password" className="text-sm font-medium">
                      {t('Password')}
                    </label>
                    <input
                      id="password"
                      name="password"
                      type="password"
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="h-10 w-full rounded-md border border-input bg-background px-3 text-base sm:text-sm"
                    />
                  </div>
                </>
              )}

              <button
                type="submit"
                disabled={loading}
                className="h-10 w-full rounded-md bg-primary text-sm font-medium text-primary-foreground disabled:opacity-50"
              >
                {loading ? t('Signing in…') : needsTwoFactor ? t('Verify and sign in') : t('Sign in')}
              </button>

              {needsTwoFactor && (
                <button
                  type="button"
                  onClick={() => {
                    setNeedsTwoFactor(false);
                    setTwoFactorCode('');
                    setError(null);
                  }}
                  className="w-full text-center text-sm text-muted-foreground underline"
                >
                  {t('Use a different account')}
                </button>
              )}
            </form>
          }
        />

        {!needsTwoFactor && step === 'address' && (
          <>
            {(!signIn || signIn.registration || signIn.byInvitation) && (
              <p className="text-center text-sm text-muted-foreground">
                {t.rich('No account yet? <1>Create one</1>', [<Link href="/register" className="underline" />])}
              </p>
            )}

            {signIn?.password !== false && (
              <p className="text-center text-sm text-muted-foreground">
                {t.rich('Forgot password? <1>Reset it</1>', [<Link href="/forgot-password" className="underline" />])}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
