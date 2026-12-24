'use client';

import { useState } from 'react';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { authApi } from '@/lib/api';
import { useT } from '@/lib/i18n/use-t';
import { usePagePath } from '@/lib/hooks/use-page-path';

/** Shown on every page until the address is confirmed, which booking needs. */
export function VerifyEmailBanner() {
  const t = useT();
  const { user } = useAuth();
  const pathname = usePagePath();
  const [sending, setSending] = useState(false);

  // === false: an older API does not send the field at all.
  if (user?.emailVerified !== false || pathname === '/verify-email') return null;

  const resend = async () => {
    setSending(true);
    try {
      await authApi.resendVerificationEmail();
      toast({ title: t('Email sent'), description: t('Open the link we sent to {email}.', { email: user.email }) });
    } catch (error: unknown) {
      toast({
        title: t('Email not sent'),
        description: t.message(error instanceof Error ? error.message : 'Please try again later.'),
        variant: 'destructive',
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      role="region"
      aria-label={t('Confirm your email address')}
      className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-b bg-muted px-4 py-2 text-sm"
    >
      <p>
        {t.rich('Please confirm your email address to book appointments. We sent a link to <1>{email}</1>.', [<strong />], { email: user.email })}
      </p>
      <Button variant="outline" size="sm" onClick={resend} disabled={sending}>
        {sending ? t('Sending...') : t('Send it again')}
      </Button>
    </div>
  );
}
