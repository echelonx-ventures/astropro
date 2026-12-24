'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { TimezoneSelect, WeeklyHours } from '@/components/consultant/weekly-hours';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { consultantsApi } from '@/lib/api';
import type { Application, AvailabilityWindow } from '@/lib/api/types';
import { currencyName, priceStep } from '@/lib/currencies';
import { useSiteSettings } from '@/lib/hooks/use-site-settings';
import { useFields } from '@/lib/hooks/use-fields';
import { useAction } from '@/lib/hooks/use-action';
import { cn } from '@/lib/utils/cn';
import { weeklyHoursProblem } from '@/lib/weekly-hours';
import { useT } from '@/lib/i18n/use-t';

const DURATIONS = [15, 30, 45, 60, 90, 120];
const WORKING_WEEK = [1, 2, 3, 4, 5].map((dayOfWeek) => ({ dayOfWeek, startTime: '09:00', endTime: '17:00' }));

const SELECT = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm';

/** Filled in once to apply, and again to correct a rejected application. */
export function ApplicationForm({ previous, onSent }: { previous: Application | null; onSent: () => void }) {
  const t = useT();
  const { user } = useAuth();
  const { fields, find } = useFields();
  const currencies = useSiteSettings()?.currencies ?? [];
  const [form, setForm] = useState({
    domain: previous && find(previous.domain) ? previous.domain : (fields[0]?.id ?? ''),
    tagline: previous?.tagline ?? '',
    bio: previous?.bio ?? '',
    yearsOfExperience: String(previous?.yearsOfExperience ?? ''),
    licenseNumber: previous?.licenseNumber ?? '',
    specialties: previous?.specialties ?? [],
    consultationFee: String(previous?.consultationFee ?? ''),
    currency: currencies.some(({ code }) => code === previous?.currency) ? previous!.currency : (user?.currency ?? currencies[0]?.code ?? ''),
    appointmentDurationMinutes: previous?.appointmentDurationMinutes ?? 30,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || user?.timezone || 'UTC',
  });
  const [hours, setHours] = useState<AvailabilityWindow[]>(WORKING_WEEK);
  const [problem, setProblem] = useState<string | null>(null);
  const field = find(form.domain);
  // Those of an earlier application stay to be chosen.
  const specialties = [...new Set([...(field?.specialties ?? []), ...form.specialties])];
  const set = (update: Partial<typeof form>) => setForm((current) => ({ ...current, ...update }));

  const apply = useAction(consultantsApi.apply, { success: t('Application sent'), onSuccess: onSent });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found =
      (specialties.length > 0 && form.specialties.length === 0 && t('Choose at least one specialty')) ||
      (hours.length === 0 && t('Add the hours you are available')) ||
      weeklyHoursProblem(hours);
    setProblem(found || null);
    if (found) return;
    apply.mutate({
      ...form,
      tagline: form.tagline.trim() || undefined,
      licenseNumber: form.licenseNumber.trim() || undefined,
      bio: form.bio.trim(),
      yearsOfExperience: Number(form.yearsOfExperience),
      consultationFee: Number(form.consultationFee),
      availability: hours,
    });
  };

  return (
    <form onSubmit={submit} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>{t('What you offer')}</CardTitle>
          <CardDescription>{t('Customers see this on your profile, next to your name.')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="domain">{t('Field')}</Label>
              <select
                id="domain"
                className={SELECT}
                value={form.domain}
                onChange={(e) => set({ domain: e.target.value, specialties: [] })}
              >
                {fields.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="experience">{t('Years of experience')}</Label>
              <Input
                id="experience"
                type="number"
                min={0}
                max={80}
                step={1}
                required
                value={form.yearsOfExperience}
                onChange={(e) => set({ yearsOfExperience: e.target.value })}
              />
            </div>
          </div>
          <fieldset className="space-y-2" hidden={specialties.length === 0}>
            <legend className="text-sm font-medium">{t('Specialties')}</legend>
            <div className="flex flex-wrap gap-2">
              {specialties.map((name) => {
                const isChosen = form.specialties.includes(name);
                return (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={isChosen}
                    onClick={() =>
                      set({
                        specialties: isChosen
                          ? form.specialties.filter((other) => other !== name)
                          : [...form.specialties, name],
                      })
                    }
                    className={cn(
                      'rounded-full border px-3 py-1.5 text-sm',
                      isChosen ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-accent',
                    )}
                  >
                    {name}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <div className="space-y-2">
            <Label htmlFor="tagline">{t('Headline (optional)')}</Label>
            <Input id="tagline" maxLength={200} value={form.tagline} onChange={(e) => set({ tagline: e.target.value })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="bio">{t('About you')}</Label>
            <Textarea
              id="bio"
              rows={6}
              required
              minLength={50}
              maxLength={5000}
              value={form.bio}
              onChange={(e) => set({ bio: e.target.value })}
            />
            <p className="text-xs text-muted-foreground">{t('Your background and how you help people, in at least 50 characters.')}</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="license">{field?.needsLicence ? t('Licence number') : t('Licence number (optional)')}</Label>
            <Input
              id="license"
              maxLength={100}
              required={field?.needsLicence}
              value={form.licenseNumber}
              onChange={(e) => set({ licenseNumber: e.target.value })}
            />
            <p className="text-xs text-muted-foreground">{t('Only our review team sees this.')}</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('Price')}</CardTitle>
          <CardDescription>{t('What a customer pays for one session. The platform fee comes off this.')}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="fee">{t('Price per session')}</Label>
            <Input
              id="fee"
              type="number"
              min={priceStep(form.currency)}
              max={1000000}
              step={priceStep(form.currency)}
              required
              value={form.consultationFee}
              onChange={(e) => set({ consultationFee: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="currency">{t('Currency')}</Label>
            <select id="currency" className={SELECT} value={form.currency} onChange={(e) => set({ currency: e.target.value })}>
              {currencies.map(({ code }) => (
                <option key={code} value={code}>
                  {currencyName(code)}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="duration">{t('Session length')}</Label>
            <select
              id="duration"
              className={SELECT}
              value={form.appointmentDurationMinutes}
              onChange={(e) => set({ appointmentDurationMinutes: Number(e.target.value) })}
            >
              {[...new Set([...DURATIONS, form.appointmentDurationMinutes])].map((minutes) => (
                <option key={minutes} value={minutes}>
                  {t('{minutes} minutes', { minutes })}
                </option>
              ))}
            </select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('Weekly hours')}</CardTitle>
          <CardDescription>{t('Customers can book inside these hours. You can change them at any time.')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="max-w-sm space-y-2">
            <Label htmlFor="timezone">{t('Your timezone')}</Label>
            <TimezoneSelect id="timezone" value={form.timezone} onChange={(timezone) => set({ timezone })} />
          </div>
          <WeeklyHours value={hours} onChange={setHours} />
        </CardContent>
      </Card>

      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {t.message(problem)}
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        {t.rich('By sending this you accept the <1>terms for consultants</1>.', [<Link href="/terms#consultants" target="_blank" className="underline" />])}
      </p>
      <Button type="submit" size="lg" disabled={apply.isPending}>
        {apply.isPending ? t('Sending…') : previous ? t('Send again') : t('Send application')}
      </Button>
    </form>
  );
}
