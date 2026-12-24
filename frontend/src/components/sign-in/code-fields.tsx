'use client';

import { useEffect, useState } from 'react';
import { useSiteSettings } from '@/lib/hooks/use-site-settings';
import { useT } from '@/lib/i18n/use-t';
import { inputClass } from './account-fields';

const WAIT_SECONDS = 30;

export function PhoneField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const t = useT();
  const prefixes = useSiteSettings()?.signIn.phonePrefixes ?? [];
  return (
    <div className="space-y-2">
      <label htmlFor="phone" className="text-sm font-medium">
        {t('Mobile number')}
      </label>
      <input
        id="phone"
        name="phone"
        type="tel"
        autoComplete="tel"
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby="phone-help"
        className={inputClass}
      />
      <p id="phone-help" className="text-xs text-muted-foreground">
        {prefixes.length
          ? t('Only numbers that start with {prefixes}', { prefixes: prefixes.join(', ') })
          : t('With the country code, such as +91')}
      </p>
    </div>
  );
}

/** For the code itself, with a way to get another one after a moment. */
export function CodeField({ value, onChange, onResend }: { value: string; onChange: (value: string) => void; onResend: () => Promise<unknown> }) {
  const t = useT();
  const [wait, setWait] = useState(WAIT_SECONDS);

  useEffect(() => {
    if (wait === 0) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  return (
    <div className="space-y-2">
      <label htmlFor="code" className="text-sm font-medium">
        {t('Verification code')}
      </label>
      <input
        id="code"
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus
        required
        pattern="[0-9]{6}"
        maxLength={6}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
        className={`${inputClass} tracking-widest`}
      />
      <button
        type="button"
        disabled={wait > 0}
        onClick={() => {
          setWait(WAIT_SECONDS);
          void onResend();
        }}
        className="text-sm underline disabled:text-muted-foreground disabled:no-underline"
      >
        {wait > 0 ? t('Send a new code in {seconds} seconds', { seconds: wait }) : t('Send a new code')}
      </button>
    </div>
  );
}
