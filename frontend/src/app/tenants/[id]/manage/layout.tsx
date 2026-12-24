'use client';

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { tenantsApi } from '@/lib/api';
import type { Tenant } from '@/lib/api/tenants';
import { STAFF_PAGES } from '@/lib/constants/staff-pages';
import { useAction } from '@/lib/hooks/use-action';
import { ManagedTenant } from '@/lib/hooks/use-staff';
import { cn } from '@/lib/utils/cn';
import { errorMessage } from '@/lib/utils/format';
import { usePagePath } from '@/lib/hooks/use-page-path';

/** The staff pages, for the customers and the money of one tenant. */
export default function ManageTenantLayout({ children }: { children: ReactNode }) {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { data: tenant, error } = useQuery({
    queryKey: ['tenant', id],
    queryFn: () => tenantsApi.get(id),
    enabled: Boolean(user?.twoFactorEnabled),
  });

  if (user && !user.twoFactorEnabled) {
    return (
      <p>
        Turn on two-factor authentication to manage a tenant.{' '}
        <Link href="/2fa-setup" className="underline">
          Turn it on
        </Link>
      </p>
    );
  }
  if (error) return <p role="alert" className="text-destructive">{errorMessage(error)}</p>;
  if (!tenant) return <p role="status">Loading…</p>;
  return (
    <div className="space-y-6">
      <Banner tenant={tenant} />
      {tenant.needsReason ? (
        <ReasonForm tenant={tenant} />
      ) : (
        <Pages key={tenant.id} tenant={tenant}>
          {children}
        </Pages>
      )}
    </div>
  );
}

/** Always says whose data this is, and leads to the other tenants. */
function Banner({ tenant }: { tenant: Tenant }) {
  const router = useRouter();
  const { data } = useQuery({ queryKey: ['tenants'], queryFn: tenantsApi.list });
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border-2 border-primary p-4">
      <p>
        You are working in <strong>{tenant.name}</strong>
      </p>
      <div className="flex flex-wrap items-center gap-4">
        {data && data.items.length > 1 && (
          <select
            aria-label="Switch to another tenant"
            className="h-10 max-w-60 rounded-md border bg-background px-3 text-sm"
            value={tenant.id}
            onChange={(event) => router.push(`/tenants/${event.target.value}/manage`)}
          >
            {data.items.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        )}
        <Link href={`/tenants/${tenant.id}`} className="inline-flex items-center gap-2 text-sm hover:underline">
          <ArrowLeft className="h-4 w-4" />
          Its settings
        </Link>
      </div>
    </div>
  );
}

function ReasonForm({ tenant }: { tenant: Tenant }) {
  const [reason, setReason] = useState('');
  const visit = useAction(() => tenantsApi.visit(tenant.id, reason.trim()), { success: 'Open for 8 hours' });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    visit.mutate(undefined);
  };
  return (
    <form onSubmit={submit} className="max-w-lg space-y-4">
      <h1 className="text-2xl font-bold">Why do you need this data?</h1>
      <p className="text-muted-foreground">
        These are the customers of {tenant.name}. Your reason goes into its history, where its Owners can read it. Then the data is open for 8 hours.
      </p>
      <div className="space-y-2">
        <Label htmlFor="reason">Reason</Label>
        <Input id="reason" value={reason} minLength={5} maxLength={300} required onChange={(event) => setReason(event.target.value)} />
      </div>
      <Button type="submit" disabled={visit.isPending || reason.trim().length < 5}>
        Open the data
      </Button>
    </form>
  );
}

function Pages({ tenant, children }: { tenant: Tenant; children: ReactNode }) {
  const pathname = usePagePath();
  const router = useRouter();
  // Its own store: what was loaded for one tenant never shows up in another.
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 } } }));
  const base = `/tenants/${tenant.id}/manage`;
  const pages = STAFF_PAGES.filter(({ area }) => tenant.can[area].level !== 'HIDDEN');
  const isAllowed = pages.some(({ path }) => pathname === base + path);
  const first = pages[0]?.path;

  useEffect(() => {
    if (!isAllowed && first !== undefined) router.replace(base + first);
  }, [isAllowed, first, base, router]);

  if (pages.length === 0) return <p>You are not allowed to see the customers or payments of this tenant.</p>;
  return (
    <QueryClientProvider client={client}>
      <ManagedTenant.Provider value={tenant}>
        <nav aria-label={tenant.name} className="flex gap-1 overflow-x-auto border-b pb-2">
          {pages.map(({ name, path, icon: Icon }) => (
            <Link
              key={path}
              href={base + path}
              aria-current={pathname === base + path ? 'page' : undefined}
              className={cn(
                'flex items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium',
                pathname === base + path ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-accent',
              )}
            >
              <Icon className="h-4 w-4" />
              {name}
            </Link>
          ))}
        </nav>
        {isAllowed && children}
      </ManagedTenant.Provider>
    </QueryClientProvider>
  );
}
