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
import type { Application, AvailabilityWindow, ConsultantDomain } from '@/lib/api/types';
import { useAction } from '@/lib/hooks/use-action';
import { cn } from '@/lib/utils/cn';
import { humanize } from '@/lib/utils/format';
import { weeklyHoursProblem } from '@/lib/weekly-hours';

const SPECIALTIES: Record<ConsultantDomain, string[]> = {
  LEGAL: ['Corporate Law', 'Family Law', 'Criminal Law', 'Intellectual Property', 'Immigration Law', 'Tax Law', 'Real Estate Law', 'Employment Law'],
  ASTROLOGY: ['Vedic Astrology', 'Western Astrology', 'Horoscope Reading', 'Palmistry', 'Numerology', 'Tarot Reading', 'Vastu Shastra', 'Gemstone Consultation'],
  MEDICAL: ['General Medicine', 'Cardiology', 'Dermatology', 'Psychiatry', 'Pediatrics', 'Gynecology', 'Orthopedics', 'Neurology'],
  EDUCATION: ['Career Counseling', 'Study Abroad', 'Test Preparation', 'Skill Development', 'Language Learning', 'Academic Tutoring', 'Professional Certification', 'Mentorship'],
};
const DOMAINS = Object.keys(SPECIALTIES) as ConsultantDomain[];
/** Professions that need a licence to practise. */
const LICENSED: ConsultantDomain[] = ['LEGAL', 'MEDICAL'];
const CURRENCIES = ['USD', 'EUR', 'GBP', 'INR'];
const DURATIONS = [15, 30, 45, 60, 90, 120];
const WORKING_WEEK = [1, 2, 3, 4, 5].map((dayOfWeek) => ({ dayOfWeek, startTime: '09:00', endTime: '17:00' }));

const SELECT = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm';

/** Filled in once to apply, and again to correct a rejected application. */
export function ApplicationForm({ previous, onSent }: { previous: Application | null; onSent: () => void }) {
  const { user } = useAuth();
  const [form, setForm] = useState({
    domain: previous?.domain ?? ('LEGAL' as ConsultantDomain),
    tagline: previous?.tagline ?? '',
    bio: previous?.bio ?? '',
    yearsOfExperience: String(previous?.yearsOfExperience ?? ''),
    licenseNumber: previous?.licenseNumber ?? '',
    specialties: previous?.specialties ?? [],
    consultationFee: String(previous?.consultationFee ?? ''),
    currency: previous?.currency ?? 'USD',
    appointmentDurationMinutes: previous?.appointmentDurationMinutes ?? 30,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || user?.timezone || 'UTC',
  });
  const [hours, setHours] = useState<AvailabilityWindow[]>(WORKING_WEEK);
  const [problem, setProblem] = useState<string | null>(null);
  const set = (update: Partial<typeof form>) => setForm((current) => ({ ...current, ...update }));

  const apply = useAction(consultantsApi.apply, { success: 'Application sent', onSuccess: onSent });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found =
      (form.specialties.length === 0 && 'Choose at least one specialty') ||
      (hours.length === 0 && 'Add the hours you are available') ||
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
          <CardTitle>What you offer</CardTitle>
          <CardDescription>Customers see this on your profile, next to your name.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="domain">Field</Label>
              <select
                id="domain"
                className={SELECT}
                value={form.domain}
                onChange={(e) => set({ domain: e.target.value as ConsultantDomain, specialties: [] })}
              >
                {DOMAINS.map((domain) => (
                  <option key={domain} value={domain}>
                    {humanize(domain)}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="experience">Years of experience</Label>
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
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Specialties</legend>
            <div className="flex flex-wrap gap-2">
              {SPECIALTIES[form.domain].map((name) => {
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
            <Label htmlFor="tagline">Headline (optional)</Label>
            <Input id="tagline" maxLength={200} value={form.tagline} onChange={(e) => set({ tagline: e.target.value })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="bio">About you</Label>
            <Textarea
              id="bio"
              rows={6}
              required
              minLength={50}
              maxLength={5000}
              value={form.bio}
              onChange={(e) => set({ bio: e.target.value })}
            />
            <p className="text-xs text-muted-foreground">Your background and how you help people, in at least 50 characters.</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="license">Licence number{LICENSED.includes(form.domain) ? '' : ' (optional)'}</Label>
            <Input
              id="license"
              maxLength={100}
              required={LICENSED.includes(form.domain)}
              value={form.licenseNumber}
              onChange={(e) => set({ licenseNumber: e.target.value })}
            />
            <p className="text-xs text-muted-foreground">Only our review team sees this.</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Price</CardTitle>
          <CardDescription>What a customer pays for one session. The platform fee comes off this.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="fee">Price per session</Label>
            <Input
              id="fee"
              type="number"
              min={1}
              max={1000000}
              step={0.01}
              required
              value={form.consultationFee}
              onChange={(e) => set({ consultationFee: e.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="currency">Currency</Label>
            <select id="currency" className={SELECT} value={form.currency} onChange={(e) => set({ currency: e.target.value })}>
              {CURRENCIES.map((currency) => (
                <option key={currency}>{currency}</option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="duration">Session length</Label>
            <select
              id="duration"
              className={SELECT}
              value={form.appointmentDurationMinutes}
              onChange={(e) => set({ appointmentDurationMinutes: Number(e.target.value) })}
            >
              {[...new Set([...DURATIONS, form.appointmentDurationMinutes])].map((minutes) => (
                <option key={minutes} value={minutes}>
                  {minutes} minutes
                </option>
              ))}
            </select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Weekly hours</CardTitle>
          <CardDescription>Customers can book inside these hours. You can change them at any time.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="max-w-sm space-y-2">
            <Label htmlFor="timezone">Your timezone</Label>
            <TimezoneSelect id="timezone" value={form.timezone} onChange={(timezone) => set({ timezone })} />
          </div>
          <WeeklyHours value={hours} onChange={setHours} />
        </CardContent>
      </Card>

      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        By sending this you accept the{' '}
        <Link href="/terms#consultants" target="_blank" className="underline">
          terms for consultants
        </Link>
        .
      </p>
      <Button type="submit" size="lg" disabled={apply.isPending}>
        {apply.isPending ? 'Sending…' : previous ? 'Send again' : 'Send application'}
      </Button>
    </form>
  );
}
