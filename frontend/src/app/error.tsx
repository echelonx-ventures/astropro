'use client';

import { useEffect } from 'react';
import * as Sentry from '@sentry/nextjs';
import { useT } from '@/lib/i18n/use-t';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useT();
  useEffect(() => {
    console.error('App error:', error);
    Sentry.captureException(error);
  }, [error]);

  return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <div className="max-w-md text-center">
        <h1 className="text-2xl font-bold text-foreground mb-2">{t('Something went wrong')}</h1>
        <p className="text-muted-foreground mb-6">
          {t('An unexpected error occurred. You can try refreshing the page or go back to the homepage.')}
        </p>
        <div className="flex gap-3 justify-center">
          <button
            onClick={reset}
            className="px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90"
          >
            {t('Try again')}
          </button>
          {/* A real page load: what broke may still be in memory. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a
            href="/"
            className="px-4 py-2 border border-border rounded-md hover:bg-accent"
          >
            {t('Go home')}
          </a>
        </div>
      </div>
    </div>
  );
}