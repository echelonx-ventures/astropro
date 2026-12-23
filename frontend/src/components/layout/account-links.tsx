'use client';

import Link from 'next/link';
import { useAuth } from '@/components/providers/auth-provider';
import { NotificationBell } from '@/components/ui/notification-bell';
import { homePathForRole } from '@/lib/constants/roles';

/** Header links for public pages: sign-in for visitors, the dashboard for members. */
export function AccountLinks() {
  const { user, isLoading } = useAuth();
  if (isLoading) return null;

  if (user) {
    return (
      <>
        <NotificationBell />
        <Link href={homePathForRole(user.role)} className="hover:underline">
          Dashboard
        </Link>
      </>
    );
  }

  return (
    <>
      <Link href="/login" className="hover:underline">
        Sign in
      </Link>
      <Link href="/register" className="rounded-md bg-primary px-3 py-1.5 text-primary-foreground">
        Get started
      </Link>
    </>
  );
}
