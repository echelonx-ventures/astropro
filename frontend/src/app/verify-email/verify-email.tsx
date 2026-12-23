'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { authApi } from '@/lib/api';

/**
 * Waits for a click instead of confirming on its own: mail scanners open links,
 * and they must not confirm an address for someone who does not own it.
 */
export function VerifyEmail() {
  const token = useSearchParams().get('token');
  const { user, refreshUser } = useAuth();
  const [state, setState] = useState<'ready' | 'working' | 'done' | 'sent'>('ready');
  const [error, setError] = useState<string | null>(token ? null : 'This link is not complete.');

  const run = async (action: () => Promise<void>, next: 'done' | 'sent') => {
    setState('working');
    setError(null);
    try {
      await action();
      setState(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Please try again.');
      setState('ready');
    }
  };

  if (state === 'done') {
    return (
      <>
        <h1 className="text-2xl font-semibold">Your email address is confirmed</h1>
        <p className="text-muted-foreground">You can book appointments now.</p>
        <Link href="/consultants" className="inline-block">
          <Button>Find a consultant</Button>
        </Link>
      </>
    );
  }

  return (
    <>
      <h1 className="text-2xl font-semibold">Confirm your email address</h1>
      {error && (
        <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </p>
      )}
      {state === 'sent' && <p role="status">We sent a new link to {user?.email}.</p>}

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
          {state === 'working' ? 'Confirming...' : 'Confirm'}
        </Button>
      )}

      {error && user && !user.emailVerified && (
        <Button variant="outline" onClick={() => run(authApi.resendVerificationEmail, 'sent')}>
          Send a new link
        </Button>
      )}
      {error && !user && (
        <p className="text-sm text-muted-foreground">
          <Link href="/login" className="underline">
            Sign in
          </Link>{' '}
          to get a new link.
        </p>
      )}
    </>
  );
}
