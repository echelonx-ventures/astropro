'use client';

import { API_URL } from '@/lib/api-url';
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

const OAUTH_ERRORS: Record<string, string> = {
  oauth_failed: mark('Google sign-in did not complete. Please try again or use your email and password.'),
  oauth_unavailable: mark('Google sign-in is not available. Please use your email and password.'),
  oauth_unverified: mark('Google has not verified your email address, so it cannot be used to sign in.'),
  oauth_link_required:
    mark('You already have an account with this email. Sign in with your password (or use "Forgot password"), then connect Google in Settings.'),
  account_inactive: mark('This account is not active. Please contact support.'),
};

function LoginForm() {
  const t = useT();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refreshUser } = useAuth();
  const googleSignIn = useSiteSettings()?.googleSignIn;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [needsTwoFactor, setNeedsTwoFactor] = useState(false);
  const [error, setError] = useState<string | null>(OAUTH_ERRORS[searchParams.get('error') ?? ''] ?? null);
  const [loading, setLoading] = useState(false);

  const handleGoogleLogin = () => {
    window.location.href = `${API_URL}/auth/oauth/google`;
  };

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
      const target = safeCallbackUrl(searchParams.get('callbackUrl')) ?? homePathForRole(result.user?.role);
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
            {needsTwoFactor ? t('Two-factor verification') : t('Welcome back')}
          </h1>
          <p className="text-sm text-muted-foreground">
            {needsTwoFactor
              ? t('Enter the 6-digit code from your authenticator app, or one of your backup codes.')
              : t('Sign in to manage your appointments and consultations.')}
          </p>
        </div>

        {googleSignIn && !needsTwoFactor && (
          <>
            <button
              type="button"
              onClick={handleGoogleLogin}
              className="flex w-full items-center justify-center gap-2 rounded-md border border-input bg-background px-4 py-2.5 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="currentColor"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="currentColor"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="currentColor"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              {t('Continue with Google')}
            </button>
            {/* The first Google sign-in creates an account, and records this consent. */}
            <p className="text-center text-xs text-muted-foreground">
              {t.rich('If you are new here, continuing means you are at least 18 and accept the <1>Terms</1> and <2>Privacy Policy</2>.', [<Link href="/terms" target="_blank" className="underline" />, <Link href="/privacy" target="_blank" className="underline" />])}
            </p>

            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <span className="w-full border-t" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-background px-2 text-muted-foreground">{t('Or continue with email')}</span>
              </div>
            </div>
          </>
        )}

        <form className="space-y-4" onSubmit={handleSubmit}>
          {error && (
            <div role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
              {t.message(error)}
            </div>
          )}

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

        {!needsTwoFactor && (
          <>
            <p className="text-center text-sm text-muted-foreground">
              {t.rich('No account yet? <1>Create one</1>', [<Link href="/register" className="underline" />])}
            </p>

            <p className="text-center text-sm text-muted-foreground">
              {t.rich('Forgot password? <1>Reset it</1>', [<Link href="/forgot-password" className="underline" />])}
            </p>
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
