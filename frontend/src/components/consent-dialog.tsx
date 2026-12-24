'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { authApi } from '@/lib/api';
import { CONSENT_NEEDED } from '@/lib/api/client';
import { useAction } from '@/lib/hooks/use-action';
import { usePagePath } from '@/lib/hooks/use-page-path';
import { useT } from '@/lib/i18n/use-t';

const POSTPONED = 'consents-postponed';

/** Asks to accept a new version of the terms. Can wait until something needs it. */
export function ConsentDialog() {
  const t = useT();
  const { user, refreshUser } = useAuth();
  const path = usePagePath();
  const [postponed, setPostponed] = useState<string | null>(null);
  const pending = user?.pendingConsents ?? [];
  const versions = JSON.stringify([user?.id, ...pending]);

  useEffect(() => {
    setPostponed(sessionStorage.getItem(POSTPONED));
    // The API refused something because of it.
    const ask = () => {
      sessionStorage.removeItem(POSTPONED);
      setPostponed(null);
      void refreshUser();
    };
    window.addEventListener(CONSENT_NEEDED, ask);
    return () => window.removeEventListener(CONSENT_NEEDED, ask);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const accept = useAction(() => authApi.acceptConsents(Object.fromEntries(pending.map(({ page, version }) => [page, version]))), {
    success: t('Thank you'),
  });
  const later = () => {
    sessionStorage.setItem(POSTPONED, versions);
    setPostponed(versions);
  };

  // They have to be able to read the texts.
  const isReading = path === '/terms' || path === '/privacy';
  return (
    <Dialog open={pending.length > 0 && !isReading && postponed !== versions} onOpenChange={(open) => !open && later()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t('Something has changed')}</DialogTitle>
          <DialogDescription>
            {t('Please read and accept the new version before you book, pay or send something. Until then you can still see and cancel what you have, download your data, or delete your account.')}
          </DialogDescription>
        </DialogHeader>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {pending.map(({ page }) => (
            <li key={page}>
              <Link href={`/${page}`} target="_blank" className="underline">
                {page === 'terms' ? t('Terms of Service') : t('Privacy Policy')}
              </Link>
            </li>
          ))}
        </ul>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={later}>
            {t('Not now')}
          </Button>
          {/* After a refusal the text may be another one by now. */}
          <Button disabled={accept.isPending} onClick={() => accept.mutate(undefined, { onSettled: () => void refreshUser() })}>
            {t('I accept')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
