'use client';

import { useQuery } from '@tanstack/react-query';
import { SettingsCard } from '@/components/admin/settings-card';
import { DataView } from '@/components/data-view';
import { tenantsApi } from '@/lib/api';
import type { ConfigurationArea, Tenant } from '@/lib/api/tenants';
import { isAtLeast } from '@/lib/tenants';

const NOTES: Record<ConfigurationArea, string> = {
  brand: 'What visitors see first. Changes show within some seconds.',
  legal: 'Every version is kept, and each customer’s consent says which one they accepted.',
  rules: 'What is not changed here follows the platform. Changes apply to new bookings and payments.',
};

/** The brand, legal texts or rules of one tenant. */
export function Configuration({ tenant, area }: { tenant: Tenant; area: ConfigurationArea }) {
  const query = useQuery({ queryKey: ['tenant-settings', tenant.id], queryFn: () => tenantsApi.settings(tenant.id) });
  const { level, limits } = tenant.can[area];
  const isProposal = level === 'PROPOSE';
  return (
    <div className="space-y-6">
      <p className="max-w-2xl text-sm text-muted-foreground">
        {NOTES[area]}
        {typeof limits.maxCommission === 'number' && ` The commission can be at most ${limits.maxCommission} percent.`}
      </p>
      <DataView query={query}>
        {(groups) =>
          groups
            .filter((group) => group.area === area)
            .map((group) => (
              <SettingsCard
                key={group.id}
                group={group}
                readOnly={!isAtLeast(level, 'PROPOSE')}
                saveLabel={isProposal ? 'Send for approval' : 'Save'}
                savedText={isProposal ? 'Sent for approval' : `${group.title} saved`}
                onSave={(settings) => tenantsApi.update(tenant.id, { settings })}
                onUpload={(file) => tenantsApi.uploadLogo(tenant.id, file)}
              />
            ))
        }
      </DataView>
    </div>
  );
}
