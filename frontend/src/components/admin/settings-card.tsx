'use client';

import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { API_URL } from '@/lib/api-url';
import type { Setting, SettingGroup, SettingValue } from '@/lib/api/types';
import { useAction } from '@/lib/hooks/use-action';
import { humanize } from '@/lib/utils/format';

interface Props {
  group: SettingGroup;
  onSave: (changes: Record<string, SettingValue>) => Promise<unknown>;
  onTest?: () => Promise<{ ok: boolean; message: string }>;
  /** For a setting that is a picture. */
  onUpload?: (file: File) => Promise<unknown>;
  saveLabel?: string;
  savedText?: string;
  note?: string;
  readOnly?: boolean;
}

export function SettingsCard({ group, onSave, onTest, onUpload, note, readOnly = false, saveLabel = 'Save', savedText = `${group.title} saved` }: Props) {
  /** Only what was changed here and is not saved yet, numbers as typed. null removes. */
  const [draft, setDraft] = useState<Record<string, SettingValue>>({});
  const save = useAction(onSave, { success: savedText, onSuccess: () => setDraft({}) });
  const test = useAction(async () => onTest?.());
  const upload = useAction(async (file: File) => onUpload?.(file), { success: savedText });
  const isChanged = Object.keys(draft).length > 0;
  const secrets = group.settings.filter(({ type }) => type === 'secret');

  const change = (key: string, value?: SettingValue) => {
    test.reset(); // An old result would seem to be about the new values.
    setDraft(({ [key]: _old, ...others }) => (value === undefined ? others : { ...others, [key]: value }));
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const isNumber = (key: string) => group.settings.some((setting) => setting.key === key && setting.type === 'number');
    save.mutate(
      Object.fromEntries(
        Object.entries(draft).map(([key, value]) => {
          if (value === '') return [key, null];
          return [key, value !== null && isNumber(key) ? Number(value) : value];
        }),
      ),
    );
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-lg">{group.title}</CardTitle>
          {secrets.length > 0 && (
            <Badge variant={secrets.some(({ isSet }) => isSet) ? 'default' : 'outline'}>
              {secrets.some(({ isSet }) => isSet) ? 'Key saved' : 'Not set up'}
            </Badge>
          )}
        </div>
        <CardDescription>{group.description}</CardDescription>
        {note && <p className="text-sm">{note}</p>}
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-4">
          {group.address && (
            <div className="text-sm">
              <p className="font-medium">{group.address.label}, to enter at the service</p>
              {group.address.urls.map((url) => (
                <code key={url} className="mt-1 block select-all break-all rounded bg-muted px-3 py-2">
                  {url}
                </code>
              ))}
            </div>
          )}
          <fieldset disabled={readOnly} className="grid min-w-0 gap-4 sm:grid-cols-2">
            <legend className="sr-only">{group.title}</legend>
            {group.settings.map((setting) => (
              <Field key={setting.key} setting={setting} draft={draft[setting.key]} onChange={(value) => change(setting.key, value)} onUpload={upload.mutate} />
            ))}
          </fieldset>
          <div hidden={readOnly} className={readOnly ? undefined : 'flex flex-wrap items-center gap-3'}>
            <Button type="submit" disabled={!isChanged || save.isPending}>
              {save.isPending ? 'Saving…' : saveLabel}
            </Button>
            {group.canTest && (
              <Button
                type="button"
                variant="outline"
                disabled={isChanged || test.isPending}
                onClick={() => test.mutate(undefined)}
              >
                {test.isPending ? 'Testing…' : 'Test'}
              </Button>
            )}
            <p role="status" className={`text-sm ${test.data && !test.data.ok ? 'text-destructive' : 'text-muted-foreground'}`}>
              {isChanged ? 'Not saved yet.' : test.data?.message}
            </p>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function Field({
  setting,
  draft,
  onChange,
  onUpload,
}: {
  setting: Setting;
  /** undefined: not changed */
  draft: SettingValue | undefined;
  /** undefined takes the change back */
  onChange: (value?: SettingValue) => void;
  onUpload: (file: File) => void;
}) {
  const { key, label, type } = setting;
  const isRemoved = draft === null;
  const current = draft === undefined || isRemoved ? setting.value : draft;
  const describedBy = `${key}-hint`;
  const common = { id: key, 'aria-describedby': describedBy, disabled: isRemoved };

  let hint = setting.hint;
  if (isRemoved || draft === '') hint = 'Goes back to the original value when you save.';
  else if (setting.isUnreadable) hint = 'The saved key can no longer be read. Please enter it again.';

  // An empty secret field is how it always looks: nothing was changed.
  const setText = (value: string) => onChange(type === 'secret' && value === '' ? undefined : value);
  const text = type === 'secret' ? (typeof draft === 'string' ? draft : '') : String(current ?? '');

  return (
    <div className={type === 'boolean' ? 'flex flex-col justify-end' : type === 'long' ? 'space-y-2 sm:col-span-2' : 'space-y-2'}>
      {type === 'boolean' ? (
        <label className="flex items-center gap-2 py-2 text-sm font-medium">
          <input
            {...common}
            type="checkbox"
            className="h-4 w-4 accent-primary"
            checked={current === true}
            onChange={(event) => onChange(event.target.checked)}
          />
          {label}
        </label>
      ) : (
        <Label htmlFor={key}>{label}</Label>
      )}
      {type === 'choice' && (
        <select
          {...common}
          value={text}
          onChange={(event) => onChange(event.target.value)}
          className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
        >
          {setting.options?.map((option) => (
            <option key={option} value={option}>
              {humanize(option)}
            </option>
          ))}
        </select>
      )}
      {type === 'long' && (
        <textarea
          {...common}
          rows={12}
          value={text}
          onChange={(event) => setText(event.target.value)}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
        />
      )}
      {type === 'image' && (
        <div className="flex flex-wrap items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {setting.value && !isRemoved && <img src={`${API_URL}${setting.value}`} alt="" className="h-10 w-auto max-w-40 rounded border object-contain p-1" />}
          <input
            {...common}
            type="file"
            accept="image/png,image/jpeg"
            className="min-w-0 max-w-full text-sm"
            onChange={({ target }) => {
              if (target.files?.[0]) onUpload(target.files[0]);
              target.value = ''; // The same file can be chosen again.
            }}
          />
        </div>
      )}
      {type === 'color' && (
        <div className="flex items-center gap-3">
          <input
            {...common}
            type="color"
            value={/^#[0-9a-f]{6}$/i.test(text) ? text : '#0f172a'}
            onChange={(event) => onChange(event.target.value)}
            className="h-10 w-16 rounded-md border border-input bg-background p-1"
          />
          <span className="text-sm text-muted-foreground">{text || 'Standard colour'}</span>
        </div>
      )}
      {!['boolean', 'choice', 'long', 'image', 'color'].includes(type) && (
        <Input
          {...common}
          type={type === 'secret' ? 'password' : type}
          autoComplete={type === 'secret' ? 'new-password' : 'off'}
          min={setting.min}
          max={setting.max}
          step={setting.decimals ? 'any' : undefined}
          value={text}
          placeholder={type === 'secret' ? (setting.isSet ? 'Saved. Type to replace it' : 'Not set') : undefined}
          onChange={(event) => setText(event.target.value)}
        />
      )}
      <p id={describedBy} className="text-xs text-muted-foreground">
        {hint}{' '}
        {setting.isSaved && (
          <button type="button" className="underline" onClick={() => onChange(isRemoved ? undefined : null)}>
            {isRemoved ? 'Keep it' : type === 'secret' ? 'Remove' : 'Reset'}
            <span className="sr-only"> {label}</span>
          </button>
        )}
      </p>
    </div>
  );
}
