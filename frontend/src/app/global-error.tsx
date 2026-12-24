'use client';

import { useEffect } from 'react';
import * as Sentry from '@sentry/nextjs';
import { SOURCE_LANGUAGE } from '@/lib/i18n/translate';

/** For when the layout itself fails, so there is no language, design or provider to rely on. */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang={SOURCE_LANGUAGE}>
      <body style={{ fontFamily: 'system-ui, sans-serif', textAlign: 'center', padding: '20vh 1rem' }}>
        <h1>Something went wrong</h1>
        <p>Please load the page again. If that does not help, try again in some minutes.</p>
        <button onClick={() => window.location.reload()} style={{ padding: '0.75rem 1.5rem' }}>
          Load again
        </button>
      </body>
    </html>
  );
}
