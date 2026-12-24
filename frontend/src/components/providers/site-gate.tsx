'use client';

import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { siteSettingsQuery } from '@/lib/hooks/use-site-settings';

/** The server knows which addresses have a site, and which are closed for the moment. */
export function SiteGate({ children }: { children: ReactNode }) {
  const error = useQuery(siteSettingsQuery).error as (Error & { status?: number; data?: { message?: string } }) | null;
  const isAboutSite = Boolean(error?.data?.message) && (error?.status === 404 || error?.status === 503);
  if (!isAboutSite) return children;
  return (
    <main className="flex min-h-screen items-center justify-center p-6 text-center">
      <h1 className="text-2xl font-bold">{error!.message}</h1>
    </main>
  );
}
