'use client';

import { useEffect, useState, type ComponentType, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LogOut, Menu, X } from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { SiteName } from './site-name';
import { Button } from '@/components/ui/button';
import { NotificationBell } from '@/components/ui/notification-bell';
import { cn } from '@/lib/utils/cn';
import { useT } from '@/lib/i18n/use-t';
import { usePagePath } from '@/lib/hooks/use-page-path';
import { LanguageSwitch } from '@/components/language-switch';

export interface NavItem {
  name: string;
  href: string;
  icon: ComponentType<{ className?: string }>;
}

/** Side menu and header around every consultant and admin page. */
export function DashboardShell({
  title,
  home,
  navigation,
  children,
}: {
  title: string;
  home: string;
  navigation: NavItem[];
  children: ReactNode;
}) {
  const t = useT();
  const { user, logout } = useAuth();
  const pathname = usePagePath();
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => setIsOpen(false), [pathname]);

  const isCurrent = (href: string) => pathname === href || (href !== home && pathname.startsWith(`${href}/`));

  return (
    <div className="flex min-h-screen bg-background">
      {isOpen && (
        <div className="fixed inset-0 z-40 bg-background/80 lg:hidden" aria-hidden="true" onClick={() => setIsOpen(false)} />
      )}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 h-screen w-64 flex-col border-r bg-card lg:sticky lg:top-0 lg:flex',
          isOpen ? 'flex' : 'hidden',
        )}
      >
        <div className="flex h-16 items-center justify-between border-b px-4">
          <Link href="/" className="min-w-0 font-semibold">
            <SiteName />
          </Link>
          <div className="hidden lg:block">
            <NotificationBell />
          </div>
          <Button variant="ghost" size="icon" className="lg:hidden" aria-label={t('Close menu')} onClick={() => setIsOpen(false)}>
            <X className="h-5 w-5" />
          </Button>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto p-4" aria-label={title}>
          {navigation.map(({ name, href, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={isCurrent(href) ? 'page' : undefined}
              className={cn(
                'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                isCurrent(href)
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
              )}
            >
              <Icon className="h-5 w-5 flex-shrink-0" />
              {t(name)}
            </Link>
          ))}
        </nav>
        <LanguageSwitch className="px-4 pb-2" />
        <div className="flex items-center justify-between gap-2 border-t p-4">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">
              {user?.firstName} {user?.lastName}
            </p>
            <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('Log out')}
            onClick={async () => {
              await logout();
              router.push('/login');
            }}
          >
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center gap-2 border-b px-4 lg:hidden">
          <Button variant="ghost" size="icon" aria-label={t('Open menu')} aria-expanded={isOpen} onClick={() => setIsOpen(true)}>
            <Menu className="h-5 w-5" />
          </Button>
          <span className="flex-1 font-semibold">{title}</span>
          <NotificationBell />
        </header>
        <div className="mx-auto w-full max-w-7xl flex-1 p-4 lg:p-8">{children}</div>
      </div>
    </div>
  );
}
