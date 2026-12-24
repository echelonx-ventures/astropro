'use client';

import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { tenantsApi } from '@/lib/api';
import type { Tenant } from '@/lib/api/tenants';
import { errorMessage, formatDateTime, humanize } from '@/lib/utils/format';

const NAMES: Record<string, string> = {
  canDelegate: 'May pass it on',
  isLocked: 'Locked',
  slug: 'Sub-domain',
  host: 'Domain',
  allowed: 'Only these countries',
  maxTenants: 'Tenants at most',
  maxLevels: 'Levels at most',
  maxDomains: 'Domains at most',
  maxCommission: 'Commission at most',
  maxFields: 'Fields at most',
  preset: 'Started from',
  law: 'Law',
};

/** "level: VIEW, limits: none" */
function describe(values: Record<string, unknown> | null): string {
  const show = (value: unknown): string => {
    if (value === null || value === '' || (Array.isArray(value) && value.length === 0)) return 'none';
    if (Array.isArray(value)) return value.join(', ');
    if (typeof value === 'object') return describe(value as Record<string, unknown>) || 'none';
    if (typeof value === 'boolean') return value ? 'yes' : 'no';
    // Levels, roles and statuses are written in capitals; two letters are a country.
    return /^[A-Z_]{3,}$/.test(String(value)) ? humanize(String(value)) : String(value);
  };
  return Object.entries(values ?? {})
    .map(([key, value]) => `${NAMES[key] ?? humanize(key.replace(/([A-Z])/g, '_$1'))}: ${show(value)}`)
    .join('; ');
}

export function History({ tenant }: { tenant: Tenant }) {
  const [page, setPage] = useState(1);
  const { data, error } = useQuery({
    queryKey: ['tenant-history', tenant.id, page],
    queryFn: () => tenantsApi.history(tenant.id, page),
    placeholderData: keepPreviousData,
  });
  if (error) return <p role="alert" className="text-destructive">{errorMessage(error)}</p>;
  if (!data) return <p role="status">Loading…</p>;
  return (
    <div className="space-y-4">
      <ol className="divide-y rounded-lg border">
        {data.items.map(({ id, action, oldValues, newValues, createdAt, by }) => (
          <li key={id} className="space-y-1 p-3 text-sm">
            <p>
              <span className="font-medium">{humanize(action.replace(/^TENANT_/, ''))}</span>
              <span className="text-muted-foreground">
                , {formatDateTime(createdAt)}, {by ?? 'from above this tenant, or a closed account'}
              </span>
            </p>
            {oldValues && <p className="break-words text-muted-foreground">Before: {describe(oldValues)}</p>}
            {newValues && <p className="break-words">{oldValues ? 'After: ' : ''}{describe(newValues)}</p>}
          </li>
        ))}
      </ol>
      {data.pages > 1 && (
        <div className="flex items-center gap-4 text-sm">
          <Button variant="outline" size="sm" disabled={page === 1} onClick={() => setPage(page - 1)}>
            Newer
          </Button>
          Page {page} of {data.pages}
          <Button variant="outline" size="sm" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>
            Older
          </Button>
        </div>
      )}
    </div>
  );
}
