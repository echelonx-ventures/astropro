'use client';

import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { DataView } from '@/components/data-view';
import { SELECT } from '@/components/tenants/country-picker';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { tenantsApi } from '@/lib/api';
import type { MessagePart, MessageTexts, Tenant } from '@/lib/api/tenants';
import type { Setting, SettingGroup } from '@/lib/api/types';
import { useAction } from '@/lib/hooks/use-action';
import { directionOf } from '@/lib/i18n/choose';
import { SOURCE_LANGUAGE } from '@/lib/i18n/translate';
import { changedTexts, wordingOf } from '@/lib/messages';
import { isAtLeast, languageName } from '@/lib/tenants';
import { errorMessage } from '@/lib/utils/format';

const LAYOUT = 'layout';
const PARTS: Record<string, { label: string; rows: number }> = {
  subject: { label: 'Subject', rows: 1 },
  text: { label: 'Text', rows: 6 },
  button: { label: 'Button in the email', rows: 1 },
  sms: { label: 'SMS', rows: 3 },
  greeting: { label: 'Greeting', rows: 1 },
  copy: { label: 'Above the address, if the button does not work', rows: 1 },
  footer: { label: 'At the end', rows: 2 },
};
const CHANNELS: Record<string, string> = { in_app: 'On the site', email: 'Email', sms: 'SMS' };
const TO: Record<string, string> = { customer: 'To the customer', consultant: 'To the consultant', both: 'To customers and consultants' };

/** What is typed, a moment after the last key, so that not every letter asks the server. */
function useSettled<T>(value: T): T {
  const [settled, setSettled] = useState(value);
  const text = JSON.stringify(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(JSON.parse(text) as T), 400);
    return () => clearTimeout(timer);
  }, [text]);
  return settled;
}

/** The words of every message in each language, and where it goes. */
export function Messages({ tenant, groups }: { tenant: Tenant; groups: SettingGroup[] }) {
  const settings = groups.flatMap((group) => group.settings);
  const list = settings.find(({ key }) => key === 'languages.list')?.value;
  const codes = [...new Set([...(Array.isArray(list) ? list.map(({ code }) => String(code)) : []), SOURCE_LANGUAGE])];
  const [language, setLanguage] = useState(codes[0]);
  const query = useQuery({ queryKey: ['tenant-messages', tenant.id, language], queryFn: () => tenantsApi.messages(tenant.id, language) });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Emails and other messages</CardTitle>
        <CardDescription>
          Everybody gets them in their own language. An empty box uses the text in grey. What was sent already stays as it was.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="max-w-sm space-y-2">
          <Label htmlFor="messages-language">Language of the messages</Label>
          <select id="messages-language" className={SELECT} value={language} onChange={(event) => setLanguage(event.target.value)}>
            {codes.map((code) => (
              <option key={code} value={code}>
                {languageName(code)}
              </option>
            ))}
          </select>
        </div>
        <DataView query={query}>{(data) => <Editor key={language} tenant={tenant} language={language} data={data} settings={settings} />}</DataView>
      </CardContent>
    </Card>
  );
}

function Editor({ tenant, language, data, settings }: { tenant: Tenant; language: string; data: MessageTexts; settings: Setting[] }) {
  const { level } = tenant.can.messages;
  const canEdit = isAtLeast(level, 'PROPOSE');
  const [id, setId] = useState(data.messages[0].id);
  /** By key; an empty text goes back to the inherited one. */
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [switches, setSwitches] = useState<Record<string, boolean>>({});

  const isLayout = id === LAYOUT;
  const message = data.messages.find((one) => one.id === id);
  const parts = message?.parts ?? data.layout;
  // The frame of all emails is shown around the first message.
  const shown = message ?? data.messages[0];
  const values = [...(message?.values ?? []), ...data.common];

  const texts = changedTexts(draft, data.own);
  const count = Object.keys(texts).length + Object.keys(switches).length;
  const save = useAction(() => tenantsApi.update(tenant.id, { ...(Object.keys(texts).length && { texts: { [language]: texts } }), ...(Object.keys(switches).length && { settings: switches }) }), {
    success: level === 'PROPOSE' ? 'Sent for approval' : 'Messages saved',
    onSuccess: () => {
      setDraft({});
      setSwitches({});
    },
  });

  // With what is typed, and without what was emptied.
  const example = useSettled({ id: shown.id, texts: wordingOf([...shown.parts, ...data.layout], draft, data) });
  const preview = useQuery({
    queryKey: ['message-preview', tenant.id, language, example],
    queryFn: () => tenantsApi.previewMessage(tenant.id, example.id, { language, texts: example.texts }),
    placeholderData: keepPreviousData,
    retry: false,
  });
  const test = useAction(() => tenantsApi.testMessage(tenant.id, shown.id, { language, texts: wordingOf([...shown.parts, ...data.layout], draft, data) }), {
    success: ({ sentTo }) => `Sent to ${sentTo}`,
  });

  const nameOf = ({ label, parts: its }: { label: string; parts: MessagePart[] }) =>
    `${label}${its.some(({ key }) => data.own[key] || draft[key]) ? ' (changed)' : ''}`;

  return (
    <div className="space-y-6">
      <div className="max-w-xl space-y-2">
        <Label htmlFor="message-id">Message</Label>
        <select id="message-id" className={SELECT} value={id} onChange={(event) => setId(event.target.value)}>
          <option value={LAYOUT}>{nameOf({ label: 'Around every email: greeting and end', parts: data.layout })}</option>
          {data.messages.map((one) => (
            <option key={one.id} value={one.id}>
              {nameOf(one)}
            </option>
          ))}
        </select>
        {message && <p className="text-sm text-muted-foreground">{TO[message.to]}</p>}
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <div className="min-w-0 space-y-4">
          {message && (
            <fieldset disabled={!canEdit} className="space-y-1">
              <legend className="text-sm font-medium">Where it goes</legend>
              {message.isRequired ? (
                <p className="text-sm text-muted-foreground">Always by email: nobody could sign in without it.</p>
              ) : (
                <div className="flex flex-wrap gap-x-6">
                  {message.channels.map((channel) => {
                    const key = `messages.${message.id}.${channel}`;
                    const saved = settings.find((setting) => setting.key === key)?.value === true;
                    return (
                      <label key={channel} className="flex items-center gap-2 py-2 text-sm">
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-primary"
                          checked={switches[key] ?? saved}
                          onChange={({ target }) => setSwitches(({ [key]: _old, ...others }) => (target.checked === saved ? others : { ...others, [key]: target.checked }))}
                        />
                        {CHANNELS[channel]}
                      </label>
                    );
                  })}
                </div>
              )}
              {message.channels.includes('sms') && <p className="text-xs text-muted-foreground">An SMS costs money, and needs an SMS service.</p>}
            </fieldset>
          )}
          {parts.map(({ part, key, source, shipped }) => {
            const inputId = `message-${part}`;
            return (
              <div key={key} className="space-y-2">
                <Label htmlFor={inputId}>
                  {PARTS[part].label} {!shipped && !data.platform[key] && part !== 'sms' && <Badge variant="warning">Not translated</Badge>}
                </Label>
                <Textarea
                  id={inputId}
                  lang={language}
                  dir={directionOf(language)}
                  rows={PARTS[part].rows}
                  className="min-h-10"
                  disabled={!canEdit}
                  placeholder={data.platform[key] ?? (part === 'sms' ? 'The text above, after the name of the site' : (shipped ?? source))}
                  value={draft[key] ?? data.own[key] ?? ''}
                  onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
                />
              </div>
            );
          })}
          <p className="break-words text-sm text-muted-foreground">
            These are filled in for each reader: <span className="font-mono text-xs">{values.map((name) => `{${name}}`).join(' ')}</span>
          </p>
        </div>

        <section aria-label="Preview" className="min-w-0 space-y-3">
          <h3 className="text-sm font-medium">Preview with examples{isLayout && `: ${shown.label}`}</h3>
          {preview.isError && (
            <p role="alert" className="text-sm text-destructive">
              {errorMessage(preview.error)}
            </p>
          )}
          {preview.data && !preview.isError && (
            <>
              <p className="break-words text-sm">
                <span className="text-muted-foreground">Subject:</span> {preview.data.subject}
              </p>
              {/* sandbox: a text must not be able to act as the person who is signed in. */}
              <iframe title="The email" srcDoc={preview.data.html} sandbox="" className="h-[28rem] w-full rounded-md border bg-white" />
              {shown.channels.includes('sms') && (
                <p className="break-words rounded-md border p-3 text-sm">
                  <span className="text-muted-foreground">SMS, {preview.data.sms.length} characters:</span> {preview.data.sms}
                </p>
              )}
            </>
          )}
          {canEdit && (
            <Button type="button" variant="outline" size="sm" disabled={test.isPending || preview.isError} onClick={() => test.mutate(undefined)}>
              {test.isPending ? 'Sending…' : 'Send this example to me'}
            </Button>
          )}
        </section>
      </div>

      {canEdit && (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" disabled={!count || save.isPending} onClick={() => save.mutate(undefined)}>
            {save.isPending ? 'Saving…' : level === 'PROPOSE' ? 'Send for approval' : 'Save messages'}
          </Button>
          {count > 0 && (
            <>
              <span className="text-sm text-muted-foreground">{count} changed</span>
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setDraft({});
                  setSwitches({});
                }}
              >
                Discard
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
