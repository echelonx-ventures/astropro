'use client';

import { useState, type ReactNode } from 'react';
import type { SignInWays } from '@/lib/api/site';
import { useSiteSettings } from '@/lib/hooks/use-site-settings';
import { useT } from '@/lib/i18n/use-t';
import { CodeSignIn, type CodeStep } from './code-sign-in';
import { GoogleButton } from './google-button';

type Way = 'password' | 'phone' | 'emailCode';

interface Props {
  target: string | null;
  password: ReactNode;
  isBusy?: boolean;
  onStep?: (step: CodeStep) => void;
}

/** The ways that this site offers, one form at a time. `password` is the form for the one with a password. */
export function WaysToSignIn({ target, password, isBusy = false, onStep }: Props) {
  const t = useT();
  const signIn: Pick<SignInWays, Way | 'google'> | undefined = useSiteSettings()?.signIn;
  const ways = (['password', 'phone', 'emailCode'] as const).filter((way) => signIn?.[way]);
  const [chosen, setChosen] = useState<Way | null>(null);
  const [isUnderWay, setIsUnderWay] = useState(false);
  const follow = (step: CodeStep) => {
    setIsUnderWay(step !== 'address');
    onStep?.(step);
  };
  // When the settings could not be loaded, a password is the best guess.
  const way = chosen ?? ways[0] ?? (signIn?.google ? null : 'password');
  const isAsking = isUnderWay || isBusy;
  const names: Record<Way, string> = {
    password: t('Use your password instead'),
    phone: t('Use your mobile number instead'),
    emailCode: t('Get a code by email instead'),
  };

  return (
    <>
      {signIn?.google && !isAsking && <GoogleButton hasMore={way !== null} />}
      {way === 'password' && password}
      {way === 'phone' && <CodeSignIn key="phone" by="phone" target={target} onStep={follow} />}
      {way === 'emailCode' && <CodeSignIn key="email" by="email" target={target} onStep={follow} />}
      {!isAsking && ways.length > 1 && (
        <div className="space-y-2">
          {ways
            .filter((other) => other !== way)
            .map((other) => (
              <button
                key={other}
                type="button"
                onClick={() => setChosen(other)}
                className="h-10 w-full rounded-md border border-input bg-background text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
              >
                {names[other]}
              </button>
            ))}
        </div>
      )}
    </>
  );
}
