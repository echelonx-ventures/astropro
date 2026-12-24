'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ConfirmDialog, type Confirmation } from '@/components/confirm-dialog';
import { DataView } from '@/components/data-view';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { tenantsApi } from '@/lib/api';
import type { ConsentState, Tenant } from '@/lib/api/tenants';
import { useAction } from '@/lib/hooks/use-action';

const NAMES = { terms: 'Terms of Service', privacy: 'Privacy Policy' };

/** Whether customers have to accept the texts of now, and how many have. */
export function Consents({ tenant }: { tenant: Tenant }) {
  const query = useQuery({ queryKey: ['tenant-consents', tenant.id], queryFn: () => tenantsApi.consents(tenant.id) });
  const [request, setRequest] = useState<Confirmation | null>(null);
  const ask = useAction((page: ConsentState['page']) => tenantsApi.askForConsent(tenant.id, page), { success: 'Everybody is asked from now on' });
  const stop = useAction((page: ConsentState['page']) => tenantsApi.stopAskingForConsent(tenant.id, page), { success: 'Nobody is asked any more' });
  const mayChange = tenant.can.legal.level === 'CHANGE';

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Ask customers again</CardTitle>
        <CardDescription>
          After an important change. Until they accept, customers and consultants cannot book, pay or send anything new. They can still cancel, download their data and
          delete their account. Saving a text does not ask anybody by itself.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <DataView query={query}>
          {(states) => (
            <ul className="divide-y">
              {states.map(({ page, version, askedAt, people, accepted }) => (
                <li key={page} className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-0 last:pb-0">
                  <div className="text-sm">
                    <p className="font-medium">{NAMES[page]}</p>
                    <p>
                      Accepted by {accepted} of {people} people
                    </p>
                    <p className="text-muted-foreground">
                      Version {version.length > 10 ? new Date(version).toLocaleString() : version}
                      {askedAt && `, asking since ${new Date(askedAt).toLocaleString()}`}
                    </p>
                  </div>
                  {mayChange && (
                    <div className="flex flex-wrap gap-2">
                      {askedAt && (
                        <Button variant="outline" disabled={stop.isPending} onClick={() => stop.mutate(page)}>
                          Stop asking
                        </Button>
                      )}
                      <Button
                        variant={askedAt ? 'outline' : 'default'}
                        disabled={accepted === people}
                        onClick={() =>
                          setRequest({
                            title: `Ask to accept the ${NAMES[page]} again?`,
                            description: `Whoever has not accepted the current version, ${people - accepted} so far, is asked on their next visit and cannot start anything new until then.`,
                            confirm: 'Ask them',
                            run: () => ask.mutateAsync(page),
                          })
                        }
                      >
                        {askedAt ? 'Ask for the current version' : 'Ask again'}
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </DataView>
        <ConfirmDialog request={request} onClose={() => setRequest(null)} />
      </CardContent>
    </Card>
  );
}
