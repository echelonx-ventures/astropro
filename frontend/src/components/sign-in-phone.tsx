'use client';

import { useState } from 'react';
import { useAuth } from '@/components/providers/auth-provider';
import { CodeField, PhoneField } from '@/components/sign-in/code-fields';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { authApi } from '@/lib/api';
import { useAction } from '@/lib/hooks/use-action';
import { useSiteSettings } from '@/lib/hooks/use-site-settings';
import { useT } from '@/lib/i18n/use-t';

/** The mobile number that somebody can sign in with. */
export function SignInPhone() {
  const t = useT();
  const { user, refreshUser } = useAuth();
  const isOffered = useSiteSettings()?.signIn.phone;
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [isSent, setIsSent] = useState(false);

  const send = useAction(() => authApi.requestPhoneCode(phone.trim(), t.language), { onSuccess: () => setIsSent(true) });
  const add = useAction(() => authApi.addPhone(phone.trim(), code), {
    success: t('You can now sign in with this number'),
    onSuccess: () => {
      setIsSent(false);
      setPhone('');
      setCode('');
      void refreshUser();
    },
  });
  const remove = useAction(() => authApi.removePhone(), { success: t('Number removed'), onSuccess: () => void refreshUser() });

  if (!user || (!isOffered && !user.signInPhone)) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('Mobile number')}</CardTitle>
        <CardDescription>{t('Sign in with your number and a code by SMS')}</CardDescription>
      </CardHeader>
      <CardContent>
        {user.signInPhone ? (
          <div className="flex items-center justify-between gap-4">
            <p className="font-medium">{user.signInPhone}</p>
            <Button variant="outline" disabled={remove.isPending} onClick={() => remove.mutate(undefined)}>
              {t('Remove')}
            </Button>
          </div>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              (isSent ? add : send).mutate(undefined, { onError: () => setCode('') });
            }}
          >
            {isSent ? (
              <>
                <p role="status" className="text-sm">
                  {t('We sent a 6-digit code to {address}.', { address: phone })}
                </p>
                <CodeField value={code} onChange={setCode} onResend={() => send.mutateAsync(undefined).catch(() => undefined)} />
              </>
            ) : (
              <PhoneField value={phone} onChange={setPhone} />
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={send.isPending || add.isPending}>
                {isSent ? t('Confirm') : t('Send code')}
              </Button>
              {isSent && (
                <Button type="button" variant="outline" onClick={() => setIsSent(false)}>
                  {t('Use another number')}
                </Button>
              )}
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
