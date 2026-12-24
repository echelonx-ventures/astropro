'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { authApi } from '@/lib/api';
import { useT } from '@/lib/i18n/use-t';

/**
 * Waits for a click instead of confirming on its own: mail scanners open links,
 * and they must not confirm an address for someone who does not own it.
 */
export function VerifyEmail() {
  const t = useT();
  const token = useSearchParams().get('token');
  const { user, refreshUser } = useAuth();
  const [state, setState] = useState<'ready' | 'working' | 'done' | 'sent'>('ready');
  const [error, setError] = useState<string | null>(token ? null : t('This link is not complete.'));

  const run = async (action: () => Promise<void>, next: 'done' | 'sent') => {
    setState('working');
    setError(null);
    try {
      await action();
      setState(next);
    } catch (err) {
      setError(t.message(err instanceof Error ? err.message : 'Please try again.'));
      setState('ready');
    }
  };

  if (state === 'done') {
    return (
      <>
        <h1 className="text-2xl font-semibold">{t('Your email address is confirmed')}</h1>
        <p className="text-muted-foreground">{t('You can book appointments now.')}</p>
        <Link href="/consultants" className="inline-block">
          <Button>{t('Find a consultant')}</Button>
        </Link>
      </>
    );
  }

  return (
    <>
      <h1 className="text-2xl font-semibold">{t('Confirm your email address')}</h1>
      {error && (
        <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {state === 'sent' && <p role="status">{t('We sent a new link to {email}.', { email: user?.email })}</p>}

      {token && !error && state !== 'sent' && (
        <Button
          disabled={state === 'working'}
          onClick={() =>
            run(async () => {
              await authApi.verifyEmail(token);
              await refreshUser();
            }, 'done')
          }
        >
          {state === 'working' ? t('Confirming...') : t('Confirm')}
        </Button>
      )}

      {error && user && !user.emailVerified && (
        <Button variant="outline" onClick={() => run(authApi.resendVerificationEmail, 'sent')}>
          {t('Send a new link')}
        </Button>
      )}
      {error && !user && (
        <p className="text-sm text-muted-foreground">
          {t.rich('<1>Sign in</1> to get a new link.', [<Link href="/login" className="underline" />])}
        </p>
      )}
    </>
  );
}
