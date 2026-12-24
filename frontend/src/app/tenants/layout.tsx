'use client';

import type { ReactNode } from 'react';
import { LayoutDashboard, Loader2, Network } from 'lucide-react';
import { DashboardShell } from '@/components/layout/dashboard-shell';
import { useAuth } from '@/components/providers/auth-provider';
import { homePathForRole } from '@/lib/constants/roles';
import { SourceLanguage } from '@/lib/i18n/use-t';

export default function TenantsLayout({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center" role="status" aria-label="Loading">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }
  return (
    <SourceLanguage>
      <DashboardShell
        title="Tenants"
        home={homePathForRole(user.role)}
        navigation={[
          { name: 'Dashboard', href: homePathForRole(user.role), icon: LayoutDashboard },
          { name: 'Tenants', href: '/tenants', icon: Network },
        ]}
      >
        <main>{children}</main>
      </DashboardShell>
    </SourceLanguage>
  );
}
