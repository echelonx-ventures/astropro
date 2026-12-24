'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { authApi } from '@/lib/api';
import { useAction } from '@/lib/hooks/use-action';
import { useT } from '@/lib/i18n/use-t';

const WORD = 'DELETE';

export function DeleteAccount() {
  const t = useT();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [word, setWord] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');

  const remove = useAction(
    () => authApi.deleteAccount({ ...(password && { password }), ...(code.trim() && { code: code.trim() }) }),
    // A full page load, so that nothing of the account stays in memory.
    {
      onSuccess: () => {
        queryClient.clear();
        window.location.replace('/');
      },
    },
  );

  if (!user) return null;
  const isReady = word.trim() === WORD && (!user.hasPassword || password) && (!user.twoFactorEnabled || code.trim());

  return (
    <Card className="border-destructive">
      <CardHeader>
        <CardTitle className="text-destructive">{t('Delete account')}</CardTitle>
        <CardDescription>{t('This happens immediately and cannot be undone.')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            remove.mutate(undefined);
          }}
        >
          <div className="space-y-2 rounded-lg border border-destructive/20 bg-destructive/10 p-4 text-sm">
            <p>
              {t.rich('<1>Erased:</1> your name and contact details, documents, messages you sent, AI chats and the text of your reviews.', [<span className="font-medium" />])}
            </p>
            <p>
              {t.rich('<1>Kept without your name:</1> past appointments, payments and star ratings.', [<span className="font-medium" />])}
            </p>
            <p>
              {t('Cancel upcoming appointments first.')}
              {user.consultant && <> {t('Your earnings must also be paid out before you can delete the account.')}</>}
            </p>
          </div>
          {user.hasPassword && (
            <div className="space-y-2">
              <Label htmlFor="delete-password">{t('Your password')}</Label>
              <Input
                id="delete-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
          )}
          {user.twoFactorEnabled && (
            <div className="space-y-2">
              <Label htmlFor="delete-code">{t('Code from your authenticator app, or a backup code')}</Label>
              <Input
                id="delete-code"
                autoComplete="one-time-code"
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="delete-word">{t('Type {WORD} to confirm', { WORD })}</Label>
            <Input id="delete-word" autoComplete="off" value={word} onChange={(event) => setWord(event.target.value)} />
          </div>
          <Button type="submit" variant="destructive" className="w-full" disabled={!isReady || remove.isPending}>
            <Trash2 className="mr-2 h-4 w-4" />
            {remove.isPending ? t('Deleting…') : t('Delete my account')}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
