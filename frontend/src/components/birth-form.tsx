'use client';

import { useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { PlaceSearch } from '@/components/place-search';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { BirthInput, Place } from '@/lib/api/astrology';
import { useT } from '@/lib/i18n/use-t';

export interface BirthDetails {
  /** Stays in the browser */
  name: string;
  place: Place;
  birth: BirthInput;
}

/** Today on the clock of the visitor, as the date field writes it. */
const today = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};

export function BirthForm({ onSubmit, loading }: { onSubmit: (details: BirthDetails) => void; loading: boolean }) {
  const t = useT();
  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [isTimeUnknown, setIsTimeUnknown] = useState(false);
  const [place, setPlace] = useState<Place | null>(null);
  const [isChecked, setIsChecked] = useState(false);

  const missing = {
    date: !date || date < '1900-01-01' || date > today(),
    time: !isTimeUnknown && !time,
    place: !place,
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setIsChecked(true);
    const first = (Object.keys(missing) as (keyof typeof missing)[]).find((field) => missing[field]);
    if (first) return document.getElementById(`birth-${first}`)?.focus();
    const [year, month, day] = date.split('-').map(Number);
    const [hour, minute] = time.split(':').map(Number);
    const { latitude, longitude, timeZone } = place!;
    onSubmit({ name: name.trim(), place: place!, birth: { year, month, day, ...(isTimeUnknown ? {} : { hour, minute }), latitude, longitude, timeZone } });
  };

  const problem = (field: keyof typeof missing, text: string) =>
    isChecked && missing[field] ? (
      <p id={`birth-${field}-problem`} className="mt-1 text-sm text-destructive">
        {text}
      </p>
    ) : null;
  const state = (field: keyof typeof missing) => (isChecked && missing[field] ? { 'aria-invalid': true, 'aria-describedby': `birth-${field}-problem` } : {});

  return (
    <form noValidate onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <div>
        <Label htmlFor="birth-name">{t('Name (optional)')}</Label>
        <Input id="birth-name" autoComplete="off" maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />
      </div>
      <div>
        <Label htmlFor="birth-date">{t('Date of birth')}</Label>
        <Input id="birth-date" type="date" min="1900-01-01" max={today()} value={date} onChange={(event) => setDate(event.target.value)} {...state('date')} />
        {problem('date', t('Please enter a date from 1900 until today'))}
      </div>
      <div>
        <Label htmlFor="birth-time">{t('Time of birth')}</Label>
        <Input id="birth-time" type="time" disabled={isTimeUnknown} value={isTimeUnknown ? '' : time} onChange={(event) => setTime(event.target.value)} {...state('time')} />
        {problem('time', t('Please enter the time, or say that you do not know it'))}
        <label className="mt-1 flex min-h-8 items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4" checked={isTimeUnknown} onChange={(event) => setIsTimeUnknown(event.target.checked)} />
          {t("I don't know my birth time")}
        </label>
      </div>
      <div>
        <Label htmlFor="birth-place">{t('Place of birth')}</Label>
        <PlaceSearch id="birth-place" value={place} onChange={setPlace} invalid={isChecked && missing.place} describedBy={isChecked && missing.place ? 'birth-place-problem' : undefined} />
        {problem('place', t('Please choose the place from the list'))}
      </div>
      <div className="sm:col-span-2 lg:col-span-4">
        <Button type="submit" disabled={loading}>
          {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {t('Show my chart')}
        </Button>
        <p className="mt-2 text-xs text-muted-foreground">
          {t('Use the time on the clock at that place. Summer time and older time zones are taken into account.')} {t('Your birth details are not stored.')}{' '}
          {t.rich('Places: <1>GeoNames</1> (CC BY 4.0)', [<a key="geonames" className="underline" href="https://www.geonames.org/" target="_blank" rel="noreferrer" />])}
        </p>
      </div>
    </form>
  );
}
