'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { CreateTenant } from '@/components/tenants/create-tenant';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { tenantsApi } from '@/lib/api';
import { useAction } from '@/lib/hooks/use-action';
import { asTree, countryName } from '@/lib/tenants';
import { errorMessage, formatDate } from '@/lib/utils/format';

export default function TenantsPage() {
  const { user } = useAuth();
  return (
    <div className="space-y-6">
      <Invitations />
      {user?.twoFactorEnabled ? (
        <Tree />
      ) : (
        <Card>
          <CardContent className="space-y-4 pt-6">
            <h1 className="text-2xl font-bold">Tenants</h1>
            <p>Turn on two-factor authentication to manage a tenant. It protects your platform if somebody learns your password.</p>
            <Button asChild>
              <Link href="/2fa-setup">Turn it on</Link>
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function Invitations() {
  const { refreshUser } = useAuth();
  const { data } = useQuery({ queryKey: ['tenant-invitations'], queryFn: tenantsApi.myInvitations });
  const answer = useAction(({ id, approve }: { id: string; approve: boolean }) => tenantsApi.answer(id, approve), {
    success: 'Saved',
    onSuccess: refreshUser,
  });
  return data?.items.map(({ id, tenant, role, expiresAt }) => (
    <Card key={id}>
      <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-6">
        <p>
          You are invited to manage <strong>{tenant}</strong> as {role === 'OWNER' ? 'an Owner' : 'an Admin'}, until {formatDate(expiresAt)}.
        </p>
        <div className="flex gap-2">
          <Button variant="outline" disabled={answer.isPending} onClick={() => answer.mutate({ id, approve: false })}>
            Decline
          </Button>
          <Button disabled={answer.isPending} onClick={() => answer.mutate({ id, approve: true })}>
            Accept
          </Button>
        </div>
      </CardContent>
    </Card>
  ));
}

function Tree() {
  const { data, error, isLoading } = useQuery({ queryKey: ['tenants'], queryFn: tenantsApi.list });
  const [isCreating, setIsCreating] = useState(false);
  const tree = asTree(data?.items ?? []);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">Tenants</h1>
        {data?.canCreateAtTop && (
          <Button onClick={() => setIsCreating(true)}>
            <Plus className="mr-2 h-4 w-4" />
            New tenant
          </Button>
        )}
      </div>
      {isLoading && <p role="status">Loading…</p>}
      {error && <p role="alert" className="text-destructive">{errorMessage(error)}</p>}
      {data && tree.length === 0 && (
        <p className="text-muted-foreground">
          {data.canCreateAtTop ? 'There are no tenants yet. Create the first one.' : 'You do not manage a tenant yet.'}
        </p>
      )}
      {tree.length > 0 && (
        <div className="overflow-x-auto rounded-lg border" tabIndex={0} role="region" aria-label="Tenants">
          <table className="w-full text-sm [&_td]:p-3 [&_th]:p-3 [&_th]:text-left [&_tr]:border-b [&_tbody_tr:last-child]:border-0">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Status</th>
                <th scope="col">Countries</th>
                <th scope="col">People</th>
                <th scope="col">Created</th>
              </tr>
            </thead>
            <tbody>
              {tree.map(({ id, name, slug, depth, effectiveStatus, countries, people, createdAt }) => (
                <tr key={id}>
                  <td>
                    <div style={{ paddingLeft: `${Math.min(depth, 8) * 1.25}rem` }}>
                      <Link href={`/tenants/${id}`} className="font-medium underline-offset-4 hover:underline">
                        {name}
                      </Link>
                      {depth > 0 && <span className="sr-only"> (level {depth + 1})</span>}
                      <div className="text-muted-foreground">{slug}</div>
                    </div>
                  </td>
                  <td>
                    <StatusBadge status={effectiveStatus} />
                  </td>
                  <td>{countries.length > 3 ? `${countries.length} countries` : countries.map(countryName).join(', ') || 'None'}</td>
                  <td>{people}</td>
                  <td className="whitespace-nowrap">{formatDate(createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <CreateTenant open={isCreating} onClose={() => setIsCreating(false)} />
    </>
  );
}
