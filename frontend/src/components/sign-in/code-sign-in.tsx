'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/providers/auth-provider';
import { toast } from '@/components/ui/use-toast';
import { authApi } from '@/lib/api';
import { homePathForRole } from '@/lib/constants/roles';
import { useSiteSettings } from '@/lib/hooks/use-site-settings';
import { useT } from '@/lib/i18n/use-t';
import { errorMessage } from '@/lib/utils/format';
import { CountryAndConsentFields, EmailField, FormError, inputClass, NameFields, readAccount, submitClass } from './account-fields';
import { CodeField, PhoneField } from './code-fields';

interface Props {
  by: 'email' | 'phone';
  /** Where to go afterwards; without it, the home page for the role. */
  target: string | null;
  /** While a code or the details are asked for, other ways to sign in are in the way. */
  onStep: (step: CodeStep) => void;
}

export type CodeStep = 'address' | 'code' | 'details';

/** Signs in with a code. Somebody without an account gets one on the way. */
export function CodeSignIn({ by, target, onStep }: Props) {
  const t = useT();
  const router = useRouter();
  const { refreshUser } = useAuth();
  const isOpenToAll = useSiteSettings()?.signIn.registration;
  const [step, setStep] = useState<CodeStep>('address');
  const [address, setAddress] = useState('');
  const [code, setCode] = useState('');
  const [token, setToken] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const goTo = (next: CodeStep) => {
    setStep(next);
    setCode('');
    setError(null);
    onStep(next);
  };
  const attempt = async (work: () => Promise<void>) => {
    setError(null);
    setIsBusy(true);
    try {
      await work();
    } catch (problem) {
      setError(t.message(errorMessage(problem)));
      setCode(''); // A full field would not take the next one.
    } finally {
      setIsBusy(false);
    }
  };
  const enter = async (role: string) => {
    await refreshUser();
    router.replace(target ?? homePathForRole(role));
    router.refresh();
  };

  const send = () => authApi.requestCode(address.trim(), t.language);
  const check = async () => {
    const result = await authApi.useCode(address.trim(), code);
    if (result.signUpToken) {
      setToken(result.signUpToken);
      return goTo('details');
    }
    if (result.passwordRemoved) {
      toast({
        title: t('Your email address is confirmed'),
        description: t('Nobody had confirmed it before, so the old password of this account does not work any more.'),
      });
    }
    if (result.requiresTwoFactor) return router.push(target ? `/2fa-verify?callbackUrl=${encodeURIComponent(target)}` : '/2fa-verify');
    await enter(result.user!.role);
  };
  const create = async (form: FormData) => {
    const email = by === 'phone' ? String(form.get('email')).trim() : undefined;
    const { user } = await authApi.registerWithCode({ ...readAccount(form, t.language), token, email });
    await enter(user.role);
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void attempt(async () => {
      if (step === 'code') return check();
      if (step === 'details') return create(form);
      await send();
      goTo('code');
    });
  };

  return (
    <form className="space-y-4" method="post" onSubmit={submit}>
      <FormError>{error}</FormError>
      {step === 'address' && by === 'phone' && <PhoneField value={address} onChange={setAddress} />}
      {step === 'address' && by === 'email' && (
        <div className="space-y-2">
          <label htmlFor="email" className="text-sm font-medium">
            {t('Email')}
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className={inputClass}
          />
        </div>
      )}
      {step === 'code' && (
        <>
          <p role="status" className="text-sm">
            {isOpenToAll
              ? t('We sent a 6-digit code to {address}.', { address })
              : t('If there is an account for {address}, we sent a 6-digit code to it.', { address })}
          </p>
          <CodeField value={code} onChange={setCode} onResend={() => attempt(send)} />
        </>
      )}
      {step === 'details' && (
        <>
          <p role="status" className="text-sm">
            {t('You are new here. Tell us who you are to create your account.')}
          </p>
          <NameFields />
          {by === 'phone' && <EmailField />}
          <CountryAndConsentFields />
        </>
      )}
      <button type="submit" disabled={isBusy} className={submitClass}>
        {isBusy ? t('Please wait…') : step === 'address' ? t('Send code') : step === 'code' ? t('Continue') : t('Create account')}
      </button>
      {step !== 'address' && (
        <button type="button" onClick={() => goTo('address')} className="w-full text-center text-sm text-muted-foreground underline">
          {by === 'phone' ? t('Use another number') : t('Use another email address')}
        </button>
      )}
    </form>
  );
}
