'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { TimezoneSelect, WeeklyHours } from '@/components/consultant/weekly-hours';
import { PriceForm } from '@/components/consultant/price-form';
import { DataView, PageHeader } from '@/components/data-view';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { consultantsApi } from '@/lib/api';
import type { AvailabilityException, AvailabilityWindow } from '@/lib/api/types';
import { useAction } from '@/lib/hooks/use-action';
import { formatDate } from '@/lib/utils/format';
import { weeklyHoursProblem } from '@/lib/weekly-hours';
import { useT } from '@/lib/i18n/use-t';

interface Schedule {
  timezone: string;
  availability: AvailabilityWindow[];
  exceptions: AvailabilityException[];
}

export default function SchedulePage() {
  const query = useQuery({
    queryKey: ['consultant', 'schedule'],
    queryFn: async () => {
      const schedule = await consultantsApi.getOwnAvailability();
      // Only days off have an effect on what can be booked.
      return { ...schedule, exceptions: schedule.exceptions.filter((exception) => !exception.isAvailable) };
    },
  });
  return <DataView query={query}>{(schedule) => <Editor key={JSON.stringify(schedule)} saved={schedule} />}</DataView>;
}

function Editor({ saved }: { saved: Schedule }) {
  const t = useT();
  const [timezone, setTimezone] = useState(saved.timezone);
  const [hours, setHours] = useState(saved.availability);
  const [exceptions, setExceptions] = useState(saved.exceptions);
  const [date, setDate] = useState('');
  const [reason, setReason] = useState('');

  const problem = weeklyHoursProblem(hours);
  const save = useAction(
    () =>
      consultantsApi.updateAvailability({
        timezone,
        availability: hours.map(({ dayOfWeek, startTime, endTime, isAvailable }) => ({
          dayOfWeek,
          startTime,
          endTime,
          isAvailable,
        })),
        exceptions,
      }),
    { success: t('Schedule saved') },
  );
  const isChanged = JSON.stringify({ timezone, hours, exceptions }) !==
    JSON.stringify({ timezone: saved.timezone, hours: saved.availability, exceptions: saved.exceptions });

  return (
    <div className="space-y-6">
      <PageHeader title={t('Schedule and price')} description={t('Changes here do not move appointments that are already booked.')}>
        {isChanged && <span className="text-sm text-muted-foreground">{t('Not saved yet')}</span>}
        <Button disabled={!isChanged || problem !== null || save.isPending} onClick={() => save.mutate(undefined)}>
          {save.isPending ? t('Saving…') : t('Save schedule')}
        </Button>
      </PageHeader>
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {t.message(problem)}
        </p>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{t('Weekly hours')}</CardTitle>
          <CardDescription>{t('Customers see these hours in their own timezone.')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="max-w-sm space-y-2">
            <Label htmlFor="timezone">{t('Your timezone')}</Label>
            <TimezoneSelect id="timezone" value={timezone} onChange={setTimezone} />
          </div>
          <WeeklyHours value={hours} onChange={setHours} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('Days off')}</CardTitle>
          <CardDescription>{t('Nobody can book you on these dates.')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            className="flex flex-col gap-2 sm:flex-row sm:items-end"
            onSubmit={(event) => {
              event.preventDefault();
              setExceptions(
                [
                  ...exceptions.filter((other) => other.date !== date),
                  { date, isAvailable: false, reason: reason.trim() || undefined },
                ].sort((a, b) => a.date.localeCompare(b.date)),
              );
              setDate('');
              setReason('');
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="day-off">{t('Date')}</Label>
              <Input id="day-off" type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="flex-1 space-y-2">
              <Label htmlFor="day-off-reason">{t('Reason (optional, only for you)')}</Label>
              <Input id="day-off-reason" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
            <Button type="submit" variant="outline">
              {t('Add day off')}
            </Button>
          </form>
          {exceptions.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('No days off planned.')}</p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {exceptions.map((exception) => (
                <li key={exception.date} className="flex items-center justify-between gap-4 p-3 text-sm">
                  <span>
                    <span className="font-medium">{formatDate(`${exception.date}T00:00:00`)}</span>
                    {exception.reason && <span className="text-muted-foreground">, {exception.reason}</span>}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t('Remove {date}', { date: exception.date })}
                    onClick={() => setExceptions(exceptions.filter((other) => other !== exception))}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <PriceForm />
    </div>
  );
}
