'use client';

import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DataView, Pager } from '@/components/data-view';
import { SELECT } from '@/components/tenants/country-picker';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/use-toast';
import { tenantsApi } from '@/lib/api';
import type { Tenant } from '@/lib/api/tenants';
import type { SettingGroup } from '@/lib/api/types';
import { useAction } from '@/lib/hooks/use-action';
import { directionOf } from '@/lib/i18n/choose';
import { inParts, ownTexts } from '@/lib/i18n/own-texts';
import { SHIPPED, websiteTexts } from '@/lib/i18n/shipped';
import { SOURCE_LANGUAGE, textKey, type Dictionary } from '@/lib/i18n/translate';
import { isAtLeast, languageName } from '@/lib/tenants';
import { saveFile } from '@/lib/utils/format';

const PER_PAGE = 25;
const SHOW = [
  { value: 'all', label: 'All texts' },
  { value: 'own', label: 'What this site wrote itself' },
  { value: 'missing', label: 'Without a translation' },
  { value: 'changed', label: 'Changed by this tenant' },
];

/** Every text that visitors read, in one language, in the words of this tenant. */
export function Translations({ tenant, groups }: { tenant: Tenant; groups: SettingGroup[] }) {
  const list = groups.flatMap(({ settings }) => settings).find(({ key }) => key === 'languages.list')?.value;
  const codes = Array.isArray(list) ? list.map(({ code }) => String(code)).filter(Boolean) : [];
  const [chosen, setChosen] = useState('');
  const language = codes.includes(chosen) ? chosen : (codes.find((code) => code !== SOURCE_LANGUAGE) ?? SOURCE_LANGUAGE);
  const query = useQuery({
    queryKey: ['tenant-texts', tenant.id, language],
    queryFn: async () => {
      const [saved, shipped, website] = await Promise.all([tenantsApi.texts(tenant.id, language), SHIPPED[language]?.() ?? {}, websiteTexts()]);
      return { ...saved, shipped, website };
    },
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Words and translations</CardTitle>
        <CardDescription>
          Change any text that visitors read, also in {languageName(SOURCE_LANGUAGE)}. An empty box shows the text in grey. The pages for managing a site, are not part of this. Emails have their own page.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="max-w-sm space-y-2">
          <Label htmlFor="texts-language">Language of the texts</Label>
          <select id="texts-language" className={SELECT} value={language} onChange={(event) => setChosen(event.target.value)}>
            {[...new Set([...codes, SOURCE_LANGUAGE])].map((code) => (
              <option key={code} value={code}>
                {languageName(code)}
              </option>
            ))}
          </select>
        </div>
        <DataView query={query}>
          {({ own, platform, shipped, website }) => (
            <Texts key={language} tenant={tenant} language={language} own={own} inherited={{ ...shipped, ...platform }} written={ownTexts(groups)} website={website} />
          )}
        </DataView>
      </CardContent>
    </Card>
  );
}

interface TextsProps {
  tenant: Tenant;
  language: string;
  own: Dictionary;
  /** What counts without the words of this tenant. */
  inherited: Dictionary;
  written: string[];
  website: string[];
}

function Texts({ tenant, language, own, inherited, written, website }: TextsProps) {
  const { level } = tenant.can.languages;
  const canEdit = isAtLeast(level, 'PROPOSE');
  /** By key; an empty text goes back to the inherited one. */
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [show, setShow] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const file = useRef<HTMLInputElement>(null);
  const save = useAction(
    async (changes: Record<string, string | null>) => {
      for (const part of inParts(changes)) await tenantsApi.update(tenant.id, { texts: { [language]: part } });
    },
    { success: level === 'PROPOSE' ? 'Sent for approval' : 'Texts saved', onSuccess: () => setDraft({}) },
  );

  const isSource = language === SOURCE_LANGUAGE;
  const ownWritten = new Set(written);
  const sources = [...new Set([...written, ...website])];
  const isMissing = (key: string) => !isSource && !own[key] && !inherited[key];
  const words = search.trim().toLowerCase();
  const found = sources.filter((source) => {
    const key = textKey(source);
    if (show === 'own' && !ownWritten.has(source)) return false;
    // By what is saved, so that a text does not go away while it is typed.
    if (show === 'missing' && !isMissing(key)) return false;
    if (show === 'changed' && !own[key]) return false;
    return !words || [source, own[key], inherited[key]].some((text) => text?.toLowerCase().includes(words));
  });
  const totalPages = Math.max(1, Math.ceil(found.length / PER_PAGE));
  const current = Math.min(page, totalPages);

  const changes = Object.fromEntries(
    Object.entries(draft)
      .filter(([key, text]) => text.trim() !== (own[key] ?? ''))
      .map(([key, text]) => [key, text.trim() || null]),
  );
  const count = Object.keys(changes).length;

  const exportTexts = () => {
    const all = Object.fromEntries(
      sources.map((source) => {
        const key = textKey(source);
        return [source, draft[key] || own[key] || inherited[key] || (isSource ? source : '')];
      }),
    );
    saveFile(JSON.stringify(all, null, 2), 'application/json', `texts-${language}.json`);
  };

  const importTexts = async (chosen?: File) => {
    if (!chosen) return;
    try {
      const read: unknown = JSON.parse(await chosen.text());
      if (typeof read !== 'object' || read === null || Array.isArray(read)) throw new Error();
      const known = new Set(sources);
      const entries = Object.entries(read as Record<string, unknown>).filter(
        (entry): entry is [string, string] => known.has(entry[0]) && typeof entry[1] === 'string' && entry[1].trim() !== '',
      );
      const different = entries
        .map(([source, text]) => [source, textKey(source), text.trim()])
        .filter(([source, key, text]) => text !== (own[key] ?? inherited[key] ?? (isSource ? source : '')))
        .map(([, key, text]) => [key, text]);
      setDraft({ ...draft, ...Object.fromEntries(different) });
      toast({ title: `${different.length} texts differ`, description: different.length ? 'They are filled in below. Save to use them.' : `${entries.length} texts were read.` });
    } catch {
      toast({ title: 'This file cannot be read', description: 'Use a file in the form of the download: the original text, then the translation.', variant: 'destructive' });
    }
  };

  const missing = sources.filter((source) => isMissing(textKey(source))).length;
  return (
    <div className="space-y-4">
      <p className="text-sm">
        {sources.length} texts{!isSource && `, ${missing} without a translation`}. {missing > 0 && `Those are shown in the original.`}
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="texts-show">Show</Label>
          <select
            id="texts-show"
            className={SELECT}
            value={show}
            onChange={(event) => {
              setShow(event.target.value);
              setPage(1);
            }}
          >
            {SHOW.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="texts-search">Search</Label>
          <Input
            id="texts-search"
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" onClick={exportTexts}>
          Download all as a file
        </Button>
        {canEdit && (
          <>
            <Button type="button" size="sm" variant="outline" onClick={() => file.current?.click()}>
              Read a translated file
            </Button>
            <input
              ref={file}
              type="file"
              accept="application/json,.json"
              className="hidden"
              aria-label="Translated file"
              onChange={(event) => {
                void importTexts(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
          </>
        )}
      </div>

      {found.length === 0 && <p className="text-sm text-muted-foreground">There are none.</p>}
      <ul className="divide-y rounded-md border">
        {found.slice((current - 1) * PER_PAGE, current * PER_PAGE).map((source) => {
          const key = textKey(source);
          const id = `text-${key}`;
          const text = draft[key] ?? own[key] ?? '';
          return (
            <li key={key} className="grid gap-2 p-3 md:grid-cols-2 md:gap-4">
              <Label htmlFor={id} className="max-h-60 overflow-y-auto whitespace-pre-wrap break-words font-normal leading-normal">
                {source} {ownWritten.has(source) && <Badge variant="outline">Own text</Badge>} {isMissing(key) && <Badge variant="warning">Missing</Badge>}
              </Label>
              <Textarea
                id={id}
                lang={language}
                dir={directionOf(language)}
                rows={Math.min(8, Math.max(1, Math.ceil(source.length / 60), source.split('\n').length))}
                className="min-h-10"
                disabled={!canEdit}
                placeholder={inherited[key] ?? source}
                value={text}
                onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
              />
            </li>
          );
        })}
      </ul>
      <Pager page={current} totalPages={totalPages} onChange={setPage} />
      {canEdit && (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" disabled={!count || save.isPending} onClick={() => save.mutate(changes)}>
            {save.isPending ? 'Saving…' : level === 'PROPOSE' ? 'Send for approval' : 'Save texts'}
          </Button>
          {count > 0 && (
            <>
              <span className="text-sm text-muted-foreground">{count} changed</span>
              <Button type="button" variant="ghost" onClick={() => setDraft({})}>
                Discard
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
