import type { Metadata } from 'next';
import { Suspense } from 'react';
import { VerifyEmail } from './verify-email';
import { getT } from '@/lib/server/language';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: t('Confirm your email address'),
    robots: { index: false },
    // The address of this page contains the secret from the email.
    referrer: 'no-referrer',
  };
}

export default function VerifyEmailPage() {
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm space-y-6 text-center">
        <Suspense fallback={null}>
          <VerifyEmail />
        </Suspense>
      </div>
    </div>
  );
}
