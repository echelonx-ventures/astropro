'use client';

import { useState } from 'react';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { consultantsApi } from '@/lib/api';
import { currencyName, priceStep } from '@/lib/currencies';
import { useAction } from '@/lib/hooks/use-action';
import { useSiteSettings } from '@/lib/hooks/use-site-settings';
import { useT } from '@/lib/i18n/use-t';

export function PriceForm() {
  const t = useT();
  const { user, refreshUser } = useAuth();
  const saved = user?.consultant;
  const codes = useSiteSettings()?.currencies.map(({ code }) => code) ?? [];
  const [draft, setDraft] = useState<{ fee?: string; currency?: string }>({});
  const save = useAction(consultantsApi.setPrice, {
    success: t('Price saved'),
    onSuccess: async () => {
      await refreshUser();
      setDraft({});
    },
  });
  if (!saved) return null;
  const fee = draft.fee ?? String(saved.consultationFee);
  const currency = draft.currency ?? saved.currency;
  const isOff = !codes.includes(currency);

  return (
    <Card id="price">
      <CardHeader>
        <CardTitle>{t('Price')}</CardTitle>
        <CardDescription>{t('What a customer pays for one session. Appointments that are already booked keep their price.')}</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="grid items-end gap-4 sm:grid-cols-3"
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate({ consultationFee: Number(fee), currency });
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="own-fee">{t('Price per session')}</Label>
            <Input id="own-fee" type="number" min={priceStep(currency)} max={1000000} step={priceStep(currency)} required value={fee} onChange={(e) => setDraft({ ...draft, fee: e.target.value })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="own-currency">{t('Currency')}</Label>
            <select
              id="own-currency"
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={currency}
              onChange={(e) => setDraft({ ...draft, currency: e.target.value })}
            >
              {isOff && (
                <option value={currency} disabled>
                  {t('{currency}, not offered now', { currency: currencyName(currency) })}
                </option>
              )}
              {codes.map((code) => (
                <option key={code} value={code}>
                  {currencyName(code)}
                </option>
              ))}
            </select>
          </div>
          <Button type="submit" className="w-fit" disabled={isOff || save.isPending || (Number(fee) === saved.consultationFee && currency === saved.currency)}>
            {save.isPending ? t('Saving…') : t('Save price')}
          </Button>
        </form>
        {isOff && (
          <p role="alert" className="mt-4 text-sm text-destructive">
            {t('Prices in {currency} are not offered here now, so customers cannot find or book you. Please choose another currency and check your price.', { currency })}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
