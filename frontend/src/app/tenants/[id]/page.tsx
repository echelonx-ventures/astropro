'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { ConfirmDialog, type Confirmation } from '@/components/confirm-dialog';
import { StatusBadge } from '@/components/status-badge';
import { Addresses } from '@/components/tenants/addresses';
import { Configuration } from '@/components/tenants/configuration';
import { CreateTenant } from '@/components/tenants/create-tenant';
import { Details, Proposals } from '@/components/tenants/details';
import { History } from '@/components/tenants/history';
import { People } from '@/components/tenants/people';
import { Permissions } from '@/components/tenants/permissions';
import { Services } from '@/components/tenants/services';
import { Totals } from '@/components/tenants/totals';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { tenantsApi } from '@/lib/api';
import type { Tenant, TenantStatus } from '@/lib/api/tenants';
import { STAFF_PAGES } from '@/lib/constants/staff-pages';
import { useAction } from '@/lib/hooks/use-action';
import { errorMessage, humanize } from '@/lib/utils/format';

export default function TenantPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { data: tenant, error } = useQuery({
    queryKey: ['tenant', id],
    queryFn: () => tenantsApi.get(id),
    enabled: Boolean(user?.twoFactorEnabled),
  });

  return (
    <div className="space-y-6">
      <Link href="/tenants" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:underline">
        <ArrowLeft className="h-4 w-4" />
        All tenants
      </Link>
      {user && !user.twoFactorEnabled && (
        <p>
          Turn on two-factor authentication to manage a tenant.{' '}
          <Link href="/2fa-setup" className="underline">
            Turn it on
          </Link>
        </p>
      )}
      {error && <p role="alert" className="text-destructive">{errorMessage(error)}</p>}
      {!tenant && !error && user?.twoFactorEnabled && <p role="status">Loading…</p>}
      {tenant && <Content key={tenant.id} tenant={tenant} />}
    </div>
  );
}

function Content({ tenant }: { tenant: Tenant }) {
  const [isCreating, setIsCreating] = useState(false);
  const tabs = [
    { id: 'details', name: 'Details', content: <Details tenant={tenant} /> },
    tenant.people && { id: 'people', name: 'People', content: <People tenant={tenant} people={tenant.people} /> },
    tenant.permissions && { id: 'permissions', name: 'Permissions', content: <Permissions tenant={tenant} permissions={tenant.permissions} /> },
    tenant.can.brand.level !== 'HIDDEN' && { id: 'brand', name: 'Brand', content: <Configuration tenant={tenant} area="brand" /> },
    tenant.can.pages.level !== 'HIDDEN' && { id: 'pages', name: 'Pages and menus', content: <Configuration tenant={tenant} area="pages" /> },
    tenant.can.fields.level !== 'HIDDEN' && { id: 'fields', name: 'Fields', content: <Configuration tenant={tenant} area="fields" /> },
    tenant.can.currencies.level !== 'HIDDEN' && { id: 'currencies', name: 'Currencies', content: <Configuration tenant={tenant} area="currencies" /> },
    tenant.can.languages.level !== 'HIDDEN' && { id: 'languages', name: 'Languages', content: <Configuration tenant={tenant} area="languages" /> },
    tenant.can.messages.level !== 'HIDDEN' && { id: 'messages', name: 'Messages', content: <Configuration tenant={tenant} area="messages" /> },
    tenant.can.ai.level !== 'HIDDEN' && { id: 'ai', name: 'AI chat', content: <Configuration tenant={tenant} area="ai" /> },
    tenant.can.signin.level !== 'HIDDEN' && { id: 'signin', name: 'Sign-in', content: <Configuration tenant={tenant} area="signin" /> },
    tenant.can.legal.level !== 'HIDDEN' && { id: 'legal', name: 'Legal texts', content: <Configuration tenant={tenant} area="legal" /> },
    // Those of the main platform are the ones everybody else starts from: Admin > Settings.
    tenant.can.rules.level !== 'HIDDEN' && !tenant.isMain && { id: 'rules', name: 'Business rules', content: <Configuration tenant={tenant} area="rules" /> },
    tenant.addresses && { id: 'addresses', name: 'Web addresses', content: <Addresses key={tenant.addresses.slug} tenant={tenant} addresses={tenant.addresses} /> },
    tenant.can.services.level !== 'HIDDEN' && !tenant.isMain && { id: 'services', name: 'Service keys', content: <Services tenant={tenant} /> },
    tenant.seesTotals && { id: 'totals', name: 'Totals', content: <Totals tenant={tenant} /> },
    tenant.can.history.level !== 'HIDDEN' && { id: 'history', name: 'History', content: <History tenant={tenant} /> },
  ].filter((tab) => tab !== null && tab !== false);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">{tenant.name}</h1>
          <StatusBadge status={tenant.effectiveStatus} />
        </div>
        <div className="flex flex-wrap gap-2">
          {STAFF_PAGES.some(({ area }) => tenant.can[area].level !== 'HIDDEN') && (
            <Button asChild>
              <Link href={`/tenants/${tenant.id}/manage`}>Customers and payments</Link>
            </Button>
          )}
          {tenant.can.tenants.level === 'CHANGE' && tenant.effectiveStatus !== 'CLOSED' && (
            <Button variant="outline" onClick={() => setIsCreating(true)}>
              New tenant below
            </Button>
          )}
          {tenant.managesFromAbove && <StatusButtons tenant={tenant} />}
        </div>
      </div>
      {tenant.effectiveStatus !== tenant.status && (
        <p className="rounded-md border p-3 text-sm">
          A tenant above this one is {humanize(tenant.effectiveStatus).toLowerCase()}, so this one is too.
        </p>
      )}
      {tenant.managesFromAbove && tenant.status !== 'LIVE' && tenant.missing.length > 0 && (
        <p className="rounded-md border p-3 text-sm">Before it can go live, it needs: {tenant.missing.join(', ')}.</p>
      )}
      <Proposals tenant={tenant} />
      <Tabs defaultValue="details">
        <div className="overflow-x-auto">
          <TabsList>
            {tabs.map(({ id, name }) => (
              <TabsTrigger key={id} value={id}>
                {name}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        {tabs.map(({ id, content }) => (
          <TabsContent key={id} value={id} className="pt-4">
            {content}
          </TabsContent>
        ))}
      </Tabs>
      <CreateTenant open={isCreating} onClose={() => setIsCreating(false)} below={tenant} />
    </>
  );
}

function StatusButtons({ tenant: { id, name, status, missing, isSuperAdmin } }: { tenant: Tenant }) {
  const [request, setRequest] = useState<Confirmation | null>(null);
  const change = useAction((next: TenantStatus) => tenantsApi.setStatus(id, next), { success: 'Status changed' });
  const run = (next: TenantStatus) => () => change.mutateAsync(next);
  return (
    <>
      {status !== 'LIVE' && (status !== 'CLOSED' || isSuperAdmin) && (
        <Button
          disabled={missing.length > 0}
          onClick={() =>
            setRequest({ title: `Make "${name}" live?`, description: 'Its website opens for visitors at its web addresses.', confirm: 'Go live', run: run('LIVE') })
          }
        >
          Go live
        </Button>
      )}
      {status === 'LIVE' && (
        <Button
          variant="outline"
          onClick={() =>
            setRequest({
              title: `Pause "${name}"?`,
              description: 'Visitors read that it is closed for the moment. Its Owners and Admins can look at it but change nothing. The same goes for every tenant below it.',
              confirm: 'Pause',
              run: run('PAUSED'),
            })
          }
        >
          Pause
        </Button>
      )}
      {status !== 'CLOSED' && (
        <Button
          variant="outline"
          onClick={() =>
            setRequest({
              title: `Close "${name}"?`,
              description:
                'Its website is gone, and its Owners and Admins can no longer open it. The same goes for every tenant below it. Nothing is deleted, and the Super Admin can open it again.',
              confirm: 'Close tenant',
              destructive: true,
              run: run('CLOSED'),
            })
          }
        >
          Close
        </Button>
      )}
      <ConfirmDialog request={request} onClose={() => setRequest(null)} />
    </>
  );
}
