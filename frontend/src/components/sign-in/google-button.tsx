'use client';

import Link from 'next/link';
import { API_URL } from '@/lib/api-url';
import { useT } from '@/lib/i18n/use-t';

/** Leaves for Google, which sends people back to the API. */
export function GoogleButton({ hasMore }: { hasMore: boolean }) {
  const t = useT();
  return (
    <>
      <button
        type="button"
        onClick={() => {
          window.location.href = `${API_URL}/auth/oauth/google`;
        }}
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
        {t.rich('If you are new here, continuing means you are at least 18 and accept the <1>Terms</1> and <2>Privacy Policy</2>.', [
          <Link href="/terms" target="_blank" className="underline" />,
          <Link href="/privacy" target="_blank" className="underline" />,
        ])}
      </p>

      {hasMore && (
        <div className="relative">
          <div className="absolute inset-0 flex items-center">
            <span className="w-full border-t" />
          </div>
          <div className="relative flex justify-center text-xs uppercase">
            <span className="bg-background px-2 text-muted-foreground">{t('Or')}</span>
          </div>
        </div>
      )}
    </>
  );
}
