import * as Sentry from '@sentry/nextjs';
import { DATA_COLLECTION } from '@/lib/sentry-privacy';

// Next.js runs this in the browser before the page. Errors only: recordings of
// what people do here would show their questions and health to somebody else.
if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
    dataCollection: DATA_COLLECTION,
    environment: process.env.NODE_ENV,
    release: process.env.NEXT_PUBLIC_APP_VERSION || 'unknown',
  });
}
