'use client';

import { useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { Column, Item, Setting } from '@/lib/api/types';
import { CountryPicker } from '@/components/tenants/country-picker';
import { currencyName } from '@/lib/currencies';
import { newItem, toCode } from '@/lib/list-setting';
import { languageName, toSlug } from '@/lib/tenants';
import { humanize } from '@/lib/utils/format';
import { PictureInput, type Upload } from './picture-input';

const BOX = 'w-full rounded-md border border-input bg-background px-3 text-sm';
const codeName = (type: Column['type'] | undefined, code: string) => (type === 'language' ? languageName(code) : currencyName(code));

/** A field that was taken off the list since has only its code. */
const optionName = ({ options = [], optionNames = [] }: Column, option: string) => optionNames[options.indexOf(option)] ?? humanize(option);

/** Edits a list of things that all have the same columns, in their order. */
export function ListEditor({ setting, items, disabled, onChange, onUpload }: { setting: Setting; items: Item[]; disabled?: boolean; onChange: (items: Item[]) => void; onUpload?: Upload }) {
  const columns = setting.columns ?? [];
  const itemName = setting.itemName ?? 'entry';
  const [open, setOpen] = useState<number | null>(null);
  /** Data refers to these codes already. */
  const savedCodes = new Set(Array.isArray(setting.value) ? setting.value.map(({ id }) => id) : []);

  const fieldColumn = columns.find(({ type }) => type === 'field');
  const fieldName = (item: Item) => fieldColumn && optionName(fieldColumn, String(item[fieldColumn.key] ?? ''));

  const move = (from: number, to: number) => {
    const next = [...items];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
    if (open === from) setOpen(to);
    else if (open === to) setOpen(from);
  };

  const edit = (index: number, key: string, value: Item[string]) => {
    const item = items[index];
    const next = { ...item, [key]: value };
    if (key === 'name' || key === 'title') {
      const others = items.filter((_, i) => i !== index).map(({ id }) => String(id));
      const hasColumn = (type: Column['type']) => columns.find((column) => column.type === type)?.key;
      const code = hasColumn('code');
      const slug = hasColumn('slug');
      if (code && !savedCodes.has(item[code] as string)) next[code] = toCode(String(value), [...others, ...([...savedCodes] as string[])]);
      if (slug && (item[slug] ?? '') === toSlug(String(item[key] ?? ''))) next[slug] = toSlug(String(value));
    }
    onChange(items.map((other, i) => (i === index ? next : other)));
  };

  return (
    <div role="group" aria-labelledby={`${setting.key}-label`} className="space-y-3">
      {items.length === 0 && <p className="text-sm text-muted-foreground">There are none yet.</p>}
      <ol className="space-y-2">
        {items.map((item, index) => {
          const codeType = columns.find(({ key }) => key === 'code')?.type;
          const name = String(item.name || item.title || (item.kind ? humanize(String(item.kind)) : '') || (item.code ? codeName(codeType, String(item.code)) : '') || fieldName(item) || 'New');
          const isOpen = open === index;
          const panelId = `${setting.key}-${index}`;
          return (
            <li key={index} className="rounded-md border">
              <div className="flex items-center gap-1 p-1">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => setOpen(isOpen ? null : index)}
                  className="flex min-w-0 flex-1 items-center gap-2 rounded px-2 py-2 text-left text-sm font-medium hover:bg-accent"
                >
                  {isOpen ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
                  <span className="truncate">{name}</span>
                  {item.isOn === false && <Badge variant="outline">Off</Badge>}
                </button>
                <Button type="button" variant="ghost" size="icon" disabled={disabled || index === 0} aria-label={`Move ${name} up`} onClick={() => move(index, index - 1)}>
                  <ArrowUp className="h-4 w-4" />
                </Button>
                <Button type="button" variant="ghost" size="icon" disabled={disabled || index === items.length - 1} aria-label={`Move ${name} down`} onClick={() => move(index, index + 1)}>
                  <ArrowDown className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={disabled}
                  aria-label={`Remove ${name}`}
                  onClick={() => {
                    onChange(items.filter((_, i) => i !== index));
                    setOpen(null);
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
              {isOpen && (
                <div id={panelId} className="grid gap-4 border-t p-4 sm:grid-cols-2">
                  {columns
                    .filter(({ type }) => type !== 'code')
                    .map((column) => (
                      <Cell key={column.key} id={`${panelId}-${column.key}`} column={column} value={item[column.key]} onChange={(value) => edit(index, column.key, value)} onUpload={onUpload} />
                    ))}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={disabled}
        onClick={() => {
          onChange([...items, newItem(columns)]);
          setOpen(items.length);
        }}
      >
        <Plus className="mr-1 h-4 w-4" />
        Add a {itemName}
      </Button>
    </div>
  );
}

function Cell({ id, column, value, onChange, onUpload }: { id: string; column: Column; value: Item[string] | undefined; onChange: (value: Item[string]) => void; onUpload?: Upload }) {
  const { type, label, hint, options, isRequired } = column;
  const text = typeof value === 'string' ? value : '';
  const hintId = `${id}-hint`;
  const common = { id, 'aria-describedby': hint ? hintId : undefined };
  const note = hint && (
    <p id={hintId} className="text-xs text-muted-foreground">
      {hint}
    </p>
  );

  if (type === 'boolean') {
    return (
      <div className="flex flex-col justify-end">
        <label className="flex items-center gap-2 py-2 text-sm font-medium">
          <input {...common} type="checkbox" className="h-4 w-4 accent-primary" checked={value === true || (value === undefined && column.default === true)} onChange={(e) => onChange(e.target.checked)} />
          {label}
        </label>
        {note}
      </div>
    );
  }
  if (type === 'countries') {
    return (
      <div className="space-y-2 sm:col-span-2">
        <CountryPicker id={id} label={label} value={Array.isArray(value) ? value : []} onChange={onChange} />
        {note}
      </div>
    );
  }
  const isWide = type === 'long' || type === 'lines';
  return (
    <div className={isWide ? 'space-y-2 sm:col-span-2' : 'space-y-2'}>
      <Label htmlFor={id}>{label}</Label>
      {type === 'long' && <textarea {...common} rows={6} required={isRequired} value={text} onChange={(e) => onChange(e.target.value)} className={`${BOX} py-2`} />}
      {type === 'lines' && (
        <textarea {...common} rows={5} required={isRequired} value={Array.isArray(value) ? value.join('\n') : ''} onChange={(e) => onChange(e.target.value.split('\n'))} className={`${BOX} py-2`} />
      )}
      {type === 'choice' && (
        <select {...common} value={text || String(column.default ?? '')} onChange={(e) => onChange(e.target.value)} className={`${BOX} h-10`}>
          {options?.map((option) => (
            <option key={option} value={option}>
              {humanize(option)}
            </option>
          ))}
        </select>
      )}
      {(type === 'currency' || type === 'language' || type === 'field') && (
        <select {...common} required={isRequired} value={text} onChange={(e) => onChange(e.target.value)} className={`${BOX} h-10`}>
          <option value="">Choose a {type}</option>
          {type === 'field' && text && !options?.includes(text) && <option value={text}>{optionName(column, text)}</option>}
          {options?.map((option) => (
            <option key={option} value={option}>
              {type === 'field' ? optionName(column, option) : codeName(type, option)}
            </option>
          ))}
        </select>
      )}
      {type === 'number' && (
        <Input {...common} type="number" min={0} max={column.max} step="any" value={typeof value === 'number' ? value : ''} onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))} />
      )}
      {type === 'color' && (
        <div className="flex items-center gap-3">
          <input {...common} type="color" value={text || '#64748b'} onChange={(e) => onChange(e.target.value)} className="h-10 w-16 rounded-md border border-input bg-background p-1" />
          {text ? <Clear label={label} onClick={() => onChange('')} /> : <span className="text-sm text-muted-foreground">None</span>}
        </div>
      )}
      {type === 'image' && (
        <>
          <PictureInput {...common} value={text} onChange={onChange} onUpload={onUpload} />
          {text && <Clear label={label} onClick={() => onChange('')} />}
        </>
      )}
      {(type === 'text' || type === 'link' || type === 'slug') && (
        <Input {...common} required={isRequired} maxLength={type === 'link' ? 500 : 300} value={text} onChange={(e) => onChange(e.target.value)} />
      )}
      {note}
    </div>
  );
}

function Clear({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="text-sm underline" onClick={onClick}>
      Remove<span className="sr-only"> {label}</span>
    </button>
  );
}
