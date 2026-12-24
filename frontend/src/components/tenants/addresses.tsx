'use client';

import { useState, type FormEvent } from 'react';
import { ConfirmDialog, type Confirmation } from '@/components/confirm-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { tenantsApi } from '@/lib/api';
import type { Tenant } from '@/lib/api/tenants';
import { useAction } from '@/lib/hooks/use-action';
import { formatDate } from '@/lib/utils/format';

export function Addresses({ tenant, addresses }: { tenant: Tenant; addresses: NonNullable<Tenant['addresses']> }) {
  const [slug, setSlug] = useState(addresses.slug);
  const [host, setHost] = useState('');
  const setMain = useAction((id: string | null) => tenantsApi.setMainAddress(tenant.id, id), { success: 'Main address saved' });
  const [request, setRequest] = useState<Confirmation | null>(null);
  const saveSlug = useAction(() => tenantsApi.setSlug(tenant.id, slug), { success: 'Sub-domain saved' });
  const add = useAction(() => tenantsApi.addDomain(tenant.id, host), { success: 'Domain added', onSuccess: () => setHost('') });
  const verify = useAction((id: string) => tenantsApi.verifyDomain(tenant.id, id), { success: 'Domain confirmed' });
  const remove = useAction((id: string) => tenantsApi.removeDomain(tenant.id, id), { success: 'Domain removed' });
  const mayChange = tenant.can.addresses.level === 'CHANGE';
  const submit = (run: () => void) => (event: FormEvent) => {
    event.preventDefault();
    run();
  };

  const mainButton = (id: string | null, isMain: boolean, name: string) =>
    isMain ? (
      <Badge>Main address</Badge>
    ) : (
      mayChange && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={setMain.isPending}
          onClick={() =>
            setRequest({
              title: `Use ${name} in links?`,
              description: `Open ${name} first and check that the site appears there. Payment services report to the main address: enter the new one from "Service keys" there.`,
              confirm: 'Use it',
              run: () => setMain.mutateAsync(id),
            })
          }
        >
          Make main address
        </Button>
      )
    );

  return (
    <div className="space-y-6">
      <p className="max-w-2xl text-sm text-muted-foreground">
        Visitors reach this tenant at these addresses once it is live. The first visit to a new address can take a few seconds, while its
        certificate is fetched. Links in emails and messages use the main address.
      </p>
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Sub-domain</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="break-all font-medium">{addresses.host}</p>
            {!tenant.isMain && mainButton(null, !addresses.domains.some(({ isMain }) => isMain), addresses.host)}
          </div>
          <form onSubmit={submit(() => saveSlug.mutate(undefined))} className="flex flex-wrap items-end gap-4">
            <div className="min-w-0 flex-1 basis-60 space-y-2">
              <Label htmlFor="slug">Small letters, digits and hyphens</Label>
              <Input id="slug" required maxLength={50} disabled={!mayChange} value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} />
            </div>
            {mayChange && (
              <Button type="submit" disabled={slug === addresses.slug || saveSlug.isPending}>
                Save
              </Button>
            )}
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Own domains</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          {addresses.domains.length === 0 && <p className="text-muted-foreground">There are none yet.</p>}
          {addresses.domains.map(({ id, host: name, verifiedAt, isMain, record }) => (
            <div key={id} className="space-y-3 border-b pb-6 last:border-0 last:pb-0">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <p className="break-all font-medium">
                  {name}
                  <span className="font-normal text-muted-foreground">{verifiedAt ? `, confirmed ${formatDate(verifiedAt)}` : ', not confirmed yet'}</span>
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {verifiedAt && !tenant.isMain && mainButton(id, isMain, name)}
                  {mayChange && (<>
                    {!verifiedAt && (
                      <Button size="sm" disabled={verify.isPending} onClick={() => verify.mutate(id)}>
                        {verify.isPending ? 'Checking…' : 'Check now'}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setRequest({
                          title: `Remove ${name}?`,
                          description: 'To use it again, it has to be confirmed again.',
                          confirm: 'Remove',
                          destructive: true,
                          run: () => remove.mutateAsync(id),
                        })
                      }
                    >
                      Remove
                    </Button>
                  </>)}
                </div>
              </div>
              {!verifiedAt && (
                <div className="text-sm">
                  <p>To show that this domain is yours, add this entry where you manage it:</p>
                  <dl className="mt-2 space-y-1 rounded-md bg-muted p-3 font-mono text-xs">
                    {Object.entries({ Type: record.type, Name: record.name, Value: record.value }).map(([label, value]) => (
                      <div key={label} className="flex gap-2">
                        <dt className="w-12 shrink-0">{label}</dt>
                        <dd className="break-all">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
              <p className="text-sm text-muted-foreground">
                Visitors get here when the domain points to <span className="break-all font-mono text-xs">{addresses.target}</span>: with a CNAME entry, or, for a
                domain without a prefix such as example.com, with an A entry that has the same IP address.
              </p>
            </div>
          ))}
          {mayChange && (
            <form onSubmit={submit(() => add.mutate(undefined))} className="flex flex-wrap items-end gap-4">
              <div className="min-w-0 flex-1 basis-60 space-y-2">
                <Label htmlFor="host">Add a domain</Label>
                <Input id="host" required maxLength={253} placeholder="example.com" value={host} onChange={(e) => setHost(e.target.value)} />
              </div>
              <Button type="submit" variant="outline" disabled={add.isPending}>
                Add
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
      <ConfirmDialog request={request} onClose={() => setRequest(null)} />
    </div>
  );
}
