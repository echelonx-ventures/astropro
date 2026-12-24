'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { Calendar, CalendarCheck, DollarSign, FileText, LayoutDashboard, Loader2, MessageSquare, Settings, Star } from 'lucide-react';
import { DashboardShell, type NavItem } from '@/components/layout/dashboard-shell';
import { useSiteSettings } from '@/lib/hooks/use-site-settings';
import { useAuth } from '@/components/providers/auth-provider';
import { buttonVariants } from '@/components/ui/button';
import { mark } from '@/lib/i18n/translate';
import { useT } from '@/lib/i18n/use-t';
import { usePagePath } from '@/lib/hooks/use-page-path';

const NAVIGATION: NavItem[] = [
  { name: mark('Overview'), href: '/consultant/dashboard', icon: LayoutDashboard },
  { name: mark('Appointments'), href: '/consultant/appointments', icon: CalendarCheck },
  { name: mark('Schedule'), href: '/consultant/schedule', icon: Calendar },
  { name: mark('Earnings'), href: '/consultant/earnings', icon: DollarSign },
  { name: mark('Reviews'), href: '/consultant/reviews', icon: Star },
  { name: mark('Documents'), href: '/documents', icon: FileText },
  { name: mark('Messages'), href: '/messages', icon: MessageSquare },
  { name: mark('Settings'), href: '/settings', icon: Settings },
];

export default function ConsultantLayout({ children }: { children: ReactNode }) {
  const t = useT();
  const { user, isLoading } = useAuth();
  const pathname = usePagePath();
  const site = useSiteSettings();

  if (pathname === '/consultant/onboarding') return <>{children}</>;

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center" role="status" aria-label={t('Loading')}>
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!user?.consultant) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-4 text-center">
        <h1 className="text-2xl font-bold">{t('This area is for consultants')}</h1>
        <p className="text-muted-foreground">{t('Offer your own consultations by sending us an application.')}</p>
        <Link href="/consultant/onboarding" className={buttonVariants()}>
          {t('Become a consultant')}
        </Link>
      </div>
    );
  }

  const status = user.consultant.verificationStatus;
  return (
    <DashboardShell title={t('Consultant')} home="/consultant/dashboard" navigation={NAVIGATION.filter(({ href }) => href !== '/messages' || site?.messaging)}>
      {status !== 'VERIFIED' && (
        <div className="mb-6 rounded-lg border border-yellow-300 bg-yellow-50 p-4 text-sm text-yellow-900 dark:border-yellow-800 dark:bg-yellow-950 dark:text-yellow-100">
          {status === 'REJECTED'
            ? t('Your application was not approved, so customers cannot book you.')
            : t('Your application is being reviewed. Customers can book you once it is approved.')}{' '}
          <Link href="/consultant/onboarding" className="font-medium underline">
            {t('See your application')}
          </Link>
        </div>
      )}
      {children}
    </DashboardShell>
  );
}
