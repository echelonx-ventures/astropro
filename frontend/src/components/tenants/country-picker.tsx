'use client';

import { X } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { currencyName } from '@/lib/currencies';
import { countryName, COUNTRIES, languageName } from '@/lib/tenants';

export const SELECT = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm disabled:opacity-60';

/** Picks countries, or the codes given as `options`. */
export function CountryPicker({
  id,
  label,
  value,
  allowed,
  options,
  of = options ? 'currencies' : 'countries',
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  value: string[];
  /** Only these can be chosen; without it, all. */
  allowed?: string[];
  /** Codes to choose from, instead of all countries. */
  options?: string[];
  of?: 'countries' | 'currencies' | 'languages';
  disabled?: boolean;
  onChange: (value: string[]) => void;
}) {
  const nameOf = (code: string) => (of === 'languages' ? languageName(code) : of === 'currencies' ? currencyName(code) : countryName(code));
  const all = options ? options.map((code) => ({ code, name: nameOf(code) })) : COUNTRIES;
  const choices = all.filter(({ code }) => !value.includes(code) && (!allowed || allowed.includes(code)));
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {value.map((code) => (
            <li key={code} className="flex items-center gap-1 rounded-md border px-2 py-1 text-sm">
              {nameOf(code)}
              {!disabled && (
                <button
                  type="button"
                  aria-label={`Remove ${nameOf(code)}`}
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
        <option value="">{choices.length ? `Add a ${{ countries: 'country', currencies: 'currency', languages: 'language' }[of]}` : 'All are chosen'}</option>
        {choices.map(({ code, name }) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </select>
    </div>
  );
}
