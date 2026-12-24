'use client';

import { X } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { countryName, COUNTRIES } from '@/lib/tenants';

export const SELECT = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm disabled:opacity-60';

export function CountryPicker({
  id,
  label,
  value,
  allowed,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  value: string[];
  /** Only these can be chosen; without it, all. */
  allowed?: string[];
  disabled?: boolean;
  onChange: (value: string[]) => void;
}) {
  const choices = COUNTRIES.filter(({ code }) => !value.includes(code) && (!allowed || allowed.includes(code)));
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {value.map((code) => (
            <li key={code} className="flex items-center gap-1 rounded-md border px-2 py-1 text-sm">
              {countryName(code)}
              {!disabled && (
                <button
                  type="button"
                  aria-label={`Remove ${countryName(code)}`}
                  className="rounded p-1 hover:bg-accent"
                  onClick={() => onChange(value.filter((item) => item !== code))}
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <select id={id} className={SELECT} value="" disabled={disabled} onChange={(e) => onChange([...value, e.target.value].sort())}>
        <option value="">{choices.length ? 'Add a country' : 'No more countries'}</option>
        {choices.map(({ code, name }) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </select>
    </div>
  );
}
