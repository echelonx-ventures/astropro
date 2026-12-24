'use client';

import { useQuery } from '@tanstack/react-query';
import { SettingsCard } from '@/components/admin/settings-card';
import { DataView } from '@/components/data-view';
import { tenantsApi } from '@/lib/api';
import type { ConfigurationArea, Tenant } from '@/lib/api/tenants';
import { isAtLeast, languageName } from '@/lib/tenants';
import { Consents } from './consents';
import { Messages } from './messages';
import { Translations } from './translations';

const NOTES: Record<ConfigurationArea, string> = {
  brand: 'What visitors see first. Changes show within some seconds.',
  pages: 'What visitors find on this site. Changes show within some seconds.',
  fields: 'Without a list of its own, a tenant has the fields of the platform. Consultants of a field that is off are not shown and cannot be booked.',
  currencies: 'Without a list of its own, a tenant has the currencies of the platform. Consultants whose price is in one that is off are not shown and cannot be booked.',
  languages: 'Without a list of its own, a tenant has the languages of the platform. Have somebody who speaks a language read its texts before you switch it on.',
  messages: 'What customers and consultants are told by email, on the site and by SMS. Changes count for everything that is sent from then on.',
  ai: 'What the assistant in the AI chat is told before it answers. Without texts of its own, a tenant has those of the platform. The rules of the platform always count as well.',
  signin: 'What is not changed here follows the platform. Somebody who used a way that is off can still sign in with another one that is on.',
  legal: 'Every version is kept, and each customer’s consent says which one they accepted.',
  rules: 'What is not changed here follows the platform. Changes apply to new bookings and payments.',
};

/** One part of what a tenant decides about itself. */
export function Configuration({ tenant, area }: { tenant: Tenant; area: ConfigurationArea }) {
  const query = useQuery({ queryKey: ['tenant-settings', tenant.id], queryFn: () => tenantsApi.settings(tenant.id) });
  const { level, limits } = tenant.can[area];
  const isProposal = level === 'PROPOSE';
  return (
    <div className="space-y-6">
      <p className="max-w-2xl text-sm text-muted-foreground">
        {NOTES[area]}
        {typeof limits.maxCommission === 'number' && ` The commission can be at most ${limits.maxCommission} percent.`}
        {typeof limits.maxFields === 'number' && ` At most ${limits.maxFields} fields can be switched on.`}
        {Array.isArray(limits.allowed) &&
          ` Only these can be switched on: ${limits.allowed.map((code) => (area === 'languages' ? languageName(code) : code)).join(', ') || 'none'}.`}
      </p>
      <DataView query={query}>
        {(groups) => (
          <>
            {area === 'legal' && <Consents tenant={tenant} />}
            {groups
              .filter((group) => group.area === area && area !== 'messages')
              .map((group) => (
                <SettingsCard
                  key={group.id}
                  group={group}
                  readOnly={!isAtLeast(level, 'PROPOSE')}
                  saveLabel={isProposal ? 'Send for approval' : 'Save'}
                  savedText={isProposal ? 'Sent for approval' : `${group.title} saved`}
                  onSave={(settings) => tenantsApi.update(tenant.id, { settings })}
                  onUpload={(file) => tenantsApi.addPicture(tenant.id, file)}
                />
              ))}
            {area === 'messages' && <Messages tenant={tenant} groups={groups} />}
            {area === 'languages' && <Translations tenant={tenant} groups={groups} />}
          </>
        )}
      </DataView>
    </div>
  );
}
