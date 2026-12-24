'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { LogOut, Menu, X } from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { SiteName } from './site-name';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { NotificationBell } from '@/components/ui/notification-bell';
import type { Site } from '@/lib/api/site';
import { homePathForRole } from '@/lib/constants/roles';
import { useSiteSettings } from '@/lib/hooks/use-site-settings';
import { cn } from '@/lib/utils/cn';
import { mark } from '@/lib/i18n/translate';
import { useT } from '@/lib/i18n/use-t';
import { usePagePath } from '@/lib/hooks/use-page-path';
import { LanguageSwitch } from '@/components/language-switch';

interface MenuLink {
  name: string;
  href: string;
}

/** What each kind of member uses most. Consultants and admins have more in their own area. */
function memberLinks(role: string, { aiChat, messaging, fields }: Partial<Site>, managesTenants: boolean): MenuLink[] {
  const withTools = fields?.find(({ tools }) => tools === 'astrology');
  const dashboard = { name: mark('Dashboard'), href: homePathForRole(role) };
  const shared = [
    ...(messaging ? [{ name: mark('Messages'), href: '/messages' }] : []),
    { name: mark('Documents'), href: '/documents' },
    ...(managesTenants ? [{ name: mark('Tenants'), href: '/tenants' }] : []),
  ];
  if (role === 'CONSULTANT') return [dashboard, { name: mark('Appointments'), href: '/consultant/appointments' }, ...shared];
  if (role !== 'USER') return [dashboard, { name: mark('Consultants'), href: '/consultants' }, ...shared];
  return [
    dashboard,
    { name: mark('Consultants'), href: '/consultants' },
    { name: mark('Appointments'), href: '/appointments' },
    ...shared,
    ...(aiChat ? [{ name: mark('AI chat'), href: '/ai-chat' }] : []),
    ...(withTools ? [{ name: withTools.name, href: '/astrology' }] : []),
  ];
}

/** The menu on every page outside the consultant and admin areas. */
export function SiteHeader() {
  const t = useT();
  const { user, isLoading, logout } = useAuth();
  const settings = useSiteSettings();
  const pathname = usePagePath();
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => setIsOpen(false), [pathname]);

  // Until it is known who this is, show neither menu: it would jump.
  const links = isLoading ? [] : user ? memberLinks(user.role, settings ?? {}, user.managesTenants) : (settings?.menu ?? []).map(({ name, link }) => ({ name, href: link }));
  const item = ({ name, href }: MenuLink, className: string) => {
    const isCurrent = pathname === href || pathname.startsWith(`${href}/`);
    return (
      <Link
        key={`${name} ${href}`}
        href={href}
        aria-current={isCurrent ? 'page' : undefined}
        className={cn('rounded-md hover:underline', isCurrent ? 'font-semibold' : 'text-muted-foreground', className)}
      >
        {t(name)}
      </Link>
    );
  };

  return (
    <header className="border-b bg-background">
      <div className="mx-auto flex min-h-16 max-w-6xl items-center gap-4 px-4 py-2">
        <Link href="/" className="min-w-0 text-lg font-semibold">
          <SiteName />
        </Link>
        <nav aria-label={t('Main')} className="hidden flex-1 items-center gap-1 text-sm lg:flex">
          {links.map((link) => item(link, 'px-2 py-2'))}
        </nav>

        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          {user && (
            <>
              <NotificationBell />
              <Link href="/settings" aria-label={t('Your settings')} className="rounded-full">
                <Avatar className="h-8 w-8 text-xs">
                  <AvatarImage src={user.avatarUrl || undefined} alt="" />
                  <AvatarFallback>
                    {user.firstName[0]}
                    {user.lastName[0]}
                  </AvatarFallback>
                </Avatar>
              </Link>
              <Button variant="ghost" size="icon" aria-label={t('Log out')} className="hidden lg:inline-flex" onClick={logout}>
                <LogOut className="h-4 w-4" />
              </Button>
            </>
          )}
          {!user && !isLoading && (
            <>
              <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
                <Link href="/login">{t('Sign in')}</Link>
              </Button>
              <Button asChild size="sm">
                <Link href="/register">{t('Get started')}</Link>
              </Button>
            </>
          )}
          <LanguageSwitch className="hidden sm:inline-flex" />
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label={isOpen ? t('Close menu') : t('Open menu')}
            aria-expanded={isOpen}
            aria-controls="site-menu"
            onClick={() => setIsOpen(!isOpen)}
          >
            {isOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </Button>
        </div>
      </div>

      <nav id="site-menu" aria-label={t('Main')} hidden={!isOpen} className="border-t px-2 py-2 lg:hidden">
        <div className="mx-auto flex max-w-6xl flex-col">
          {links.map((link) => item(link, 'px-2 py-3'))}
          {user ? (
            <>
              {item({ name: t('Settings'), href: '/settings' }, 'px-2 py-3')}
              <button type="button" className="px-2 py-3 text-left text-muted-foreground hover:underline" onClick={logout}>
                {t('Log out')}
              </button>
            </>
          ) : (
            item({ name: t('Sign in'), href: '/login' }, 'px-2 py-3 sm:hidden')
          )}
          <LanguageSwitch className="px-2 py-2 sm:hidden" />
        </div>
      </nav>
    </header>
  );
}
