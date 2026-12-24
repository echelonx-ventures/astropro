'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { SettingsCard } from '@/components/admin/settings-card';
import { DataView, PageHeader } from '@/components/data-view';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { adminApi } from '@/lib/api';
import type { SettingGroup } from '@/lib/api/types';

export default function AdminSettingsPage() {
  const query = useQuery({ queryKey: ['admin-settings'], queryFn: adminApi.getSettings });
  const card = (group: SettingGroup) => (
    <SettingsCard key={group.id} group={group} onSave={adminApi.updateSettings} onTest={() => adminApi.testService(group.id)} />
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Changes work at once and are written to the audit log." />
      <p className="text-sm">
        The name, logo, company details and legal texts are on the page of the main platform, under{' '}
        <Link href="/tenants" className="underline">
          Tenants
        </Link>
        . Tenants follow the business rules here unless they have their own.
      </p>
      <DataView query={query}>
        {(groups) => {
          const isService = (group: (typeof groups)[number]) => group.settings.some(({ type }) => type === 'secret');
          return (
            <Tabs defaultValue="services">
              <TabsList>
                <TabsTrigger value="services">Services and keys</TabsTrigger>
                <TabsTrigger value="rules">Business rules</TabsTrigger>
              </TabsList>
              <TabsContent value="services" className="mt-6 space-y-6">
                {groups.filter(isService).map(card)}
              </TabsContent>
              <TabsContent value="rules" className="mt-6 space-y-6">
                {groups.filter((group) => !isService(group)).map(card)}
              </TabsContent>
            </Tabs>
          );
        }}
      </DataView>
    </div>
  );
}
