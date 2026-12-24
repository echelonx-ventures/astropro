'use client';

import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { AvailabilityWindow } from '@/lib/api/types';
import { DAYS, timezones } from '@/lib/weekly-hours';
import { useT } from '@/lib/i18n/use-t';

/** The hours per weekday. A day can have several, for a lunch break. */
export function WeeklyHours({
  value,
  onChange,
}: {
  value: AvailabilityWindow[];
  onChange: (value: AvailabilityWindow[]) => void;
}) {
  const t = useT();
  const change = (window: AvailabilityWindow, update: Partial<AvailabilityWindow>) =>
    onChange(value.map((other) => (other === window ? { ...other, ...update } : other)));

  return (
    <ul className="divide-y rounded-lg border">
      {DAYS.map((name, dayOfWeek) => {
        const windows = value.filter((window) => window.dayOfWeek === dayOfWeek);
        return (
          <li key={name} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-start">
            <span className="w-28 pt-2 text-sm font-medium">{t(name)}</span>
            <div className="flex-1 space-y-2">
              {windows.length === 0 && <p className="pt-2 text-sm text-muted-foreground">{t('Not available')}</p>}
              {windows.map((window, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Input
                    type="time"
                    className="min-w-0 flex-1 px-2 sm:w-32 sm:flex-none sm:px-3"
                    aria-label={t('{name} from', { name: t(name) })}
                    value={window.startTime}
                    onChange={(event) => change(window, { startTime: event.target.value })}
                  />
                  <span className="text-muted-foreground">–</span>
                  <Input
                    type="time"
                    className="min-w-0 flex-1 px-2 sm:w-32 sm:flex-none sm:px-3"
                    aria-label={t('{name} to', { name: t(name) })}
                    value={window.endTime}
                    onChange={(event) => change(window, { endTime: event.target.value })}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={t('Remove these {name} hours', { name: t(name) })}
                    onClick={() => onChange(value.filter((other) => other !== window))}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              aria-label={t('Add {name} hours', { name: t(name) })}
              onClick={() =>
                onChange([
                  ...value,
                  windows.length === 0
                    ? { dayOfWeek, startTime: '09:00', endTime: '17:00' }
                    : { dayOfWeek, startTime: '', endTime: '' },
                ])
              }
            >
              <Plus className="mr-1 h-4 w-4" /> {t('Add')}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

export function TimezoneSelect({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) {
  return (
    <select
      id={id}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
    >
      {timezones(value).map((zone) => (
        <option key={zone} value={zone}>
          {zone.replace(/_/g, ' ')}
        </option>
      ))}
    </select>
  );
}
