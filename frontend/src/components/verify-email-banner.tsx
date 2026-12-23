'use client';

import { useState } from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/use-toast';
import { authApi } from '@/lib/api';

/** Shown on every page until the address is confirmed, which booking needs. */
export function VerifyEmailBanner() {
  const { user } = useAuth();
  const pathname = usePathname();
  const [sending, setSending] = useState(false);

  // === false: an older API does not send the field at all.
  if (user?.emailVerified !== false || pathname === '/verify-email') return null;

  const resend = async () => {
    setSending(true);
    try {
      await authApi.resendVerificationEmail();
      toast({ title: 'Email sent', description: `Open the link we sent to ${user.email}.` });
    } catch (error: unknown) {
      toast({
        title: 'Email not sent',
        description: error instanceof Error ? error.message : 'Please try again later.',
        variant: 'destructive',
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      role="region"
      aria-label="Confirm your email address"
      className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-b bg-muted px-4 py-2 text-sm"
    >
      <p>
        Please confirm your email address to book appointments. We sent a link to <strong>{user.email}</strong>.
      </p>
      <Button variant="outline" size="sm" onClick={resend} disabled={sending}>
        {sending ? 'Sending...' : 'Send it again'}
      </Button>
    </div>
  );
}
