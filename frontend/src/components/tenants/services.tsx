'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { SettingsCard } from '@/components/admin/settings-card';
import { DataView } from '@/components/data-view';
import { tenantsApi } from '@/lib/api';
import type { Tenant, TenantService } from '@/lib/api/tenants';

export function Services({ tenant }: { tenant: Tenant }) {
  const queryClient = useQueryClient();
  const queryKey = ['tenant-services', tenant.id];
  const query = useQuery({ queryKey, queryFn: () => tenantsApi.services(tenant.id) });
  return (
    <div className="space-y-6">
      <p className="max-w-2xl text-sm text-muted-foreground">
        The accounts of this tenant at other services. Payments go straight to its own payment account. Keys are stored encrypted and never shown again.
      </p>
      <DataView query={query}>
        {(groups) =>
          groups.map((group) => (
            <SettingsCard
              key={group.id}
              group={group}
              note={noteOf(group)}
              readOnly={tenant.can.services.level !== 'CHANGE'}
              onSave={async (changes) => queryClient.setQueryData(queryKey, await tenantsApi.updateServices(tenant.id, changes))}
              onTest={() => tenantsApi.testService(tenant.id, group.id)}
            />
          ))
        }
      </DataView>
    </div>
  );
}

function noteOf({ usesPlatform, mayUsePlatform, settings }: TenantService): string {
  if (usesPlatform) return "Uses the platform's account. Enter an own key to use an own account instead.";
  if (settings.some(({ type, isSaved }) => type === 'secret' && isSaved)) return '';
  return mayUsePlatform ? '' : 'Off until its own keys are saved here.';
}
