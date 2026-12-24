'use client';

import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Site } from '@/lib/api/site';
import { brandCss } from '@/lib/brand-color';
import { siteSettingsQuery } from '@/lib/hooks/use-site-settings';

/**
 * The server knows which addresses have a site, and which are closed for the
 * moment. Everything inside can use useSiteSettings().
 */
export function SiteGate({ initial, children }: { initial: Site | null; children: ReactNode }) {
  const { data, error: anyError } = useQuery({ ...siteSettingsQuery, initialData: initial ?? undefined });
  const error = anyError as (Error & { status?: number; data?: { message?: string } }) | null;
  const isAboutSite = Boolean(error?.data?.message) && (error?.status === 404 || error?.status === 503);
  if (isAboutSite) {
    return (
      <main className="flex min-h-screen items-center justify-center p-6 text-center">
        <h1 className="text-2xl font-bold">{error!.message}</h1>
      </main>
    );
  }
  const css = brandCss(data?.color);
  return (
    <>
      {css && <style dangerouslySetInnerHTML={{ __html: css }} />}
      {children}
    </>
  );
}
