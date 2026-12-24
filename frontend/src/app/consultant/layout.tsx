'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Calendar, CalendarCheck, DollarSign, FileText, LayoutDashboard, Loader2, MessageSquare, Settings, Star } from 'lucide-react';
import { DashboardShell, type NavItem } from '@/components/layout/dashboard-shell';
import { useSiteSettings } from '@/lib/hooks/use-site-settings';
import { useAuth } from '@/components/providers/auth-provider';
import { buttonVariants } from '@/components/ui/button';

const NAVIGATION: NavItem[] = [
  { name: 'Overview', href: '/consultant/dashboard', icon: LayoutDashboard },
  { name: 'Appointments', href: '/consultant/appointments', icon: CalendarCheck },
  { name: 'Schedule', href: '/consultant/schedule', icon: Calendar },
  { name: 'Earnings', href: '/consultant/earnings', icon: DollarSign },
  { name: 'Reviews', href: '/consultant/reviews', icon: Star },
  { name: 'Documents', href: '/documents', icon: FileText },
  { name: 'Messages', href: '/messages', icon: MessageSquare },
  { name: 'Settings', href: '/settings', icon: Settings },
];

export default function ConsultantLayout({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  const pathname = usePathname();
  const site = useSiteSettings();

  if (pathname === '/consultant/onboarding') return <>{children}</>;

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center" role="status" aria-label="Loading">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!user?.consultant) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-4 text-center">
        <h1 className="text-2xl font-bold">This area is for consultants</h1>
        <p className="text-muted-foreground">Offer your own consultations by sending us an application.</p>
        <Link href="/consultant/onboarding" className={buttonVariants()}>
          Become a consultant
        </Link>
      </div>
    );
  }

  const status = user.consultant.verificationStatus;
  return (
    <DashboardShell title="Consultant" home="/consultant/dashboard" navigation={NAVIGATION.filter(({ href }) => href !== '/messages' || site?.messaging)}>
      {status !== 'VERIFIED' && (
        <div className="mb-6 rounded-lg border border-yellow-300 bg-yellow-50 p-4 text-sm text-yellow-900 dark:border-yellow-800 dark:bg-yellow-950 dark:text-yellow-100">
          {status === 'REJECTED'
            ? 'Your application was not approved, so customers cannot book you. '
            : 'Your application is being reviewed. Customers can book you once it is approved. '}
          <Link href="/consultant/onboarding" className="font-medium underline">
            See your application
          </Link>
        </div>
      )}
      {children}
    </DashboardShell>
  );
}
