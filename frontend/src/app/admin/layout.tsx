'use client';

import { useEffect, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Mail, Network, Settings } from 'lucide-react';
import { DashboardShell, type NavItem } from '@/components/layout/dashboard-shell';
import { useAuth } from '@/components/providers/auth-provider';
import { homePathForRole } from '@/lib/constants/roles';
import { STAFF_PAGES } from '@/lib/constants/staff-pages';
import { SourceLanguage } from '@/lib/i18n/use-t';

const NAVIGATION: NavItem[] = [
  ...STAFF_PAGES.map(({ name, path, icon }) => ({ name, href: `/admin${path}`, icon })),
  { name: 'Email templates', href: '/admin/emails/preview', icon: Mail },
];
const SUPER_ADMIN_ONLY: NavItem[] = [
  { name: 'Tenants', href: '/tenants', icon: Network },
  { name: 'Settings', href: '/admin/settings', icon: Settings },
];

/** Only decides what is shown: the API checks the role and two-factor on every request. */
export default function AdminLayout({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const isAdmin = user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN';

  useEffect(() => {
    if (!isLoading && !isAdmin) router.replace(user ? homePathForRole(user.role) : '/login?callbackUrl=/admin&reauth=1');
    else if (user && !user.twoFactorEnabled) router.replace('/2fa-setup');
  }, [isLoading, isAdmin, user, router]);

  if (!user || !isAdmin || !user.twoFactorEnabled) {
    return (
      <div className="flex min-h-screen items-center justify-center" role="status" aria-label="Loading">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }
  return (
    <SourceLanguage>
      <DashboardShell title="Admin" home="/admin" navigation={user.role === 'SUPER_ADMIN' ? [...NAVIGATION, ...SUPER_ADMIN_ONLY] : NAVIGATION}>
        {children}
      </DashboardShell>
    </SourceLanguage>
  );
}
