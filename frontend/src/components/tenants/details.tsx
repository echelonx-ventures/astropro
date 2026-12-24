'use client';

import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CountryPicker, SELECT } from '@/components/tenants/country-picker';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { tenantsApi } from '@/lib/api';
import { API_URL } from '@/lib/api-url';
import type { Company, Tenant, TenantChanges } from '@/lib/api/tenants';
import type { Item } from '@/lib/api/types';
import { useAction } from '@/lib/hooks/use-action';
import { asTree, countryName, isAtLeast, languageName } from '@/lib/tenants';
import { formatDate, humanize } from '@/lib/utils/format';

const FIELDS: Array<{ key: keyof Company; label: string; type?: string; max: number }> = [
  { key: 'legalName', label: 'Legal name', max: 200 },
  { key: 'taxNumber', label: 'Tax number', max: 50 },
  { key: 'address', label: 'Address', max: 500 },
  { key: 'contactEmail', label: 'Contact email', type: 'email', max: 255 },
  { key: 'phone', label: 'Support phone', type: 'tel', max: 30 },
  { key: 'law', label: 'Country or state whose law applies', max: 100 },
  { key: 'complaintsOfficer', label: 'Complaints officer (required in India)', max: 200 },
];

const saved = { success: ({ proposed }: { proposed: boolean }) => (proposed ? 'Sent for approval' : 'Saved') };

export function Details({ tenant }: { tenant: Tenant }) {
  // A form starts again when its data changed on the server; otherwise saving it would bring the old values back.
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {tenant.company && <CompanyForm key={JSON.stringify([tenant.name, tenant.company])} tenant={tenant} company={tenant.company} />}
      {tenant.countries && <CountriesForm key={tenant.countries.join()} tenant={tenant} countries={tenant.countries} />}
      {tenant.isSuperAdmin && <Move tenant={tenant} />}
      {!tenant.company && !tenant.countries && (
        <p className="text-muted-foreground">Nothing is shared with you here yet. Whoever is above this tenant decides what you can see.</p>
      )}
    </div>
  );
}

function CompanyForm({ tenant, company }: { tenant: Tenant; company: Company }) {
  const [name, setName] = useState(tenant.name);
  const [values, setValues] = useState(company);
  const save = useAction((changes: TenantChanges) => tenantsApi.update(tenant.id, changes), {
    ...saved,
    // The proposal is shown on its own; here it is still as before.
    onSuccess: ({ proposed }) => {
      if (!proposed) return;
      setName(tenant.name);
      setValues(company);
    },
  });
  const { level } = tenant.can.company;
  const isReadOnly = !isAtLeast(level, 'PROPOSE');
  // Only what was changed, so that a proposal shows just that.
  const changed = Object.fromEntries(FIELDS.filter(({ key }) => (values[key] ?? '') !== (company[key] ?? '')).map(({ key }) => [key, values[key]]));
  const changes = { ...(name !== tenant.name && { name }), ...(Object.keys(changed).length > 0 && { company: changed }) };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate(changes);
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Name and company</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit}>
          <fieldset disabled={isReadOnly} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Name</Label>
              <Input id="name" required minLength={2} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            {FIELDS.map(({ key, label, type, max }) => (
              <div key={key} className="space-y-2">
                <Label htmlFor={key}>{label}</Label>
                <Input id={key} type={type} maxLength={max} value={values[key] ?? ''} onChange={(e) => setValues({ ...values, [key]: e.target.value })} />
              </div>
            ))}
            {!isReadOnly && (
              <Button type="submit" disabled={save.isPending || Object.keys(changes).length === 0}>
                {level === 'PROPOSE' ? 'Send for approval' : 'Save'}
              </Button>
            )}
          </fieldset>
        </form>
      </CardContent>
    </Card>
  );
}

function CountriesForm({ tenant, countries }: { tenant: Tenant; countries: string[] }) {
  const [value, setValue] = useState(countries);
  const save = useAction((changes: TenantChanges) => tenantsApi.update(tenant.id, changes), {
    ...saved,
    onSuccess: ({ proposed }) => proposed && setValue(countries),
  });
  const { level, limits } = tenant.can.countries;
  const isReadOnly = !isAtLeast(level, 'PROPOSE');
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Countries</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <CountryPicker
          id="countries"
          label="Where customers can book from"
          value={value}
          allowed={Array.isArray(limits.allowed) ? limits.allowed : undefined}
          disabled={isReadOnly}
          onChange={setValue}
        />
        <p className="text-sm text-muted-foreground">
          {value.length ? 'Nobody from another country can book or use the AI chat. Appointments that exist stay.' : 'Without a country, people can book from everywhere.'}
        </p>
        {!isReadOnly && (
          <Button disabled={save.isPending || value.join() === countries.join()} onClick={() => save.mutate({ countries: value })}>
            {level === 'PROPOSE' ? 'Send for approval' : 'Save countries'}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function Move({ tenant }: { tenant: Tenant }) {
  const { data } = useQuery({ queryKey: ['tenants'], queryFn: tenantsApi.list });
  const tree = asTree(data?.items ?? []);
  const current = tree.find(({ id }) => id === tenant.id)?.parentId ?? '';
  const [choice, setChoice] = useState<string | null>(null);
  const move = useAction((parentId: string) => tenantsApi.move(tenant.id, parentId || null), {
    success: 'Tenant moved',
    onSuccess: () => setChoice(null),
  });

  // Itself and everything below it cannot be above it.
  const own = tree.findIndex(({ id }) => id === tenant.id);
  const after = tree.findIndex(({ depth }, index) => index > own && depth <= (tree[own]?.depth ?? 0));
  const others = tree.filter((_, index) => index < own || (after !== -1 && index >= after));
  const value = choice ?? current;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Place in the tree</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="parent">Below</Label>
          <select id="parent" className={SELECT} value={value} disabled={!data} onChange={(e) => setChoice(e.target.value)}>
            <option value="">Nothing, it is at the top</option>
            {others.map(({ id, name, depth }) => (
              <option key={id} value={id}>
                {'\u00a0\u00a0'.repeat(depth) + name}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">Everything below it moves too. The permissions and limits of the new place apply at once.</p>
        </div>
        <Button variant="outline" disabled={value === current || move.isPending} onClick={() => move.mutate(value)}>
          Move
        </Button>
      </CardContent>
    </Card>
  );
}

const describe = ({ name, company, countries }: TenantChanges): Array<[string, string]> => [
  ...(name !== undefined ? [['Name', name] as [string, string]] : []),
  ...FIELDS.filter(({ key }) => company?.[key] !== undefined).map(({ key, label }): [string, string] => [label, company![key] || 'Empty']),
  ...(countries ? [['Countries', countries.map(countryName).join(', ') || 'None'] as [string, string]] : []),
];

/** Everything in it, as the person who approves is responsible for it. */
function ProposedList({ items }: { items: Item[] }) {
  return (
    <ol className="space-y-2">
      {items.map((item, index) => (
        <li key={index}>
          {Object.entries(item)
            .map(([key, value]) => `${humanize(key)}: ${Array.isArray(value) ? value.join('; ') : value === true ? 'yes' : value === false ? 'no' : value}`)
            .join('\n')}
        </li>
      ))}
    </ol>
  );
}

function ProposedImage({ path }: { path: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={API_URL + path} alt="The proposed picture" className="h-10 w-auto max-w-40 object-contain" />;
}

export function Proposals({ tenant }: { tenant: Tenant }) {
  const decide = useAction(({ id, approve }: { id: string; approve: boolean }) => tenantsApi.decide(tenant.id, id, approve), { success: 'Saved' });
  return tenant.proposals.map(({ id, changes, settings, texts, createdAt }) => (
    <Card key={id}>
      <CardContent className="flex flex-wrap items-end justify-between gap-4 pt-6">
        <div className="min-w-0">
          <p className="font-medium">
            {tenant.managesFromAbove ? 'Proposed change' : 'Your proposal is waiting for approval'}, {formatDate(createdAt)}
          </p>
          <dl className="mt-2 text-sm">
            {describe(changes).map(([label, value]) => (
              <div key={label} className="flex gap-2">
                <dt className="text-muted-foreground">{label}:</dt>
                <dd className="break-words">{value}</dd>
              </div>
            ))}
            {settings.map(({ label, type, value }) => (
              <div key={label} className="flex gap-2">
                <dt className="text-muted-foreground">{label}:</dt>
                <dd className="max-h-60 min-w-0 overflow-y-auto whitespace-pre-wrap break-words">
                  {value === null ? 'Back to the standard' : type === 'image' ? <ProposedImage path={String(value)} /> : Array.isArray(value) ? <ProposedList items={value} /> : typeof value === 'boolean' ? (value ? 'On' : 'Off') : value}
                </dd>
              </div>
            ))}
            {Object.entries(texts).map(([language, lines]) => (
              <div key={language} className="flex gap-2">
                <dt className="text-muted-foreground">Texts in {languageName(language)}:</dt>
                <dd className="max-h-60 min-w-0 overflow-y-auto whitespace-pre-wrap break-words">
                  {Object.entries(lines)
                    .map(([source, text]) => `${source}: ${text ?? 'back to the standard'}`)
                    .join('\n')}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        {tenant.managesFromAbove && (
          <div className="flex gap-2">
            <Button variant="outline" disabled={decide.isPending} onClick={() => decide.mutate({ id, approve: false })}>
              Reject
            </Button>
            <Button disabled={decide.isPending} onClick={() => decide.mutate({ id, approve: true })}>
              Approve
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  ));
}
