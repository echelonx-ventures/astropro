'use client';

import { useQuery } from '@tanstack/react-query';
import { SettingsCard } from '@/components/admin/settings-card';
import { DataView, PageHeader } from '@/components/data-view';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { adminApi } from '@/lib/api';

export default function AdminSettingsPage() {
  const query = useQuery({ queryKey: ['admin-settings'], queryFn: adminApi.getSettings });

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="Changes work at once and are written to the audit log." />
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
                {groups.filter(isService).map((group) => (
                  <SettingsCard key={group.id} group={group} />
                ))}
              </TabsContent>
              <TabsContent value="rules" className="mt-6 space-y-6">
                {groups
                  .filter((group) => !isService(group))
                  .map((group) => (
                    <SettingsCard key={group.id} group={group} />
                  ))}
              </TabsContent>
            </Tabs>
          );
        }}
      </DataView>
    </div>
  );
}
