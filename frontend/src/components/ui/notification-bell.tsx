'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Bell } from 'lucide-react';
import { useAuth } from '@/components/providers/auth-provider';
import { useNotifications } from '@/components/providers/notification-provider';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { notificationsApi } from '@/lib/api';
import type { Notification } from '@/lib/api/types';
import { useAction } from '@/lib/hooks/use-action';
import { notificationLink } from '@/lib/notification-link';
import { cn } from '@/lib/utils/cn';
import { formatDateTime } from '@/lib/utils/format';
import { useT } from '@/lib/i18n/use-t';

export function NotificationBell() {
  const t = useT();
  const { user } = useAuth();
  const { recent, unread } = useNotifications();
  const router = useRouter();
  const markRead = useAction((id: string) => notificationsApi.markRead(id));

  const open = (notification: Notification) => {
    if (!notification.isRead) markRead.mutate(notification.id);
    router.push(notificationLink(notification, user?.role) ?? '/notifications');
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={t('Notifications, {unread} unread', { unread })}>
          <Bell className="h-5 w-5" />
          {unread > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-xs font-medium text-destructive-foreground">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" collisionPadding={16} className="w-80 max-w-[calc(100vw-2rem)]">
        <DropdownMenuLabel>{t('Notifications')}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <div className="max-h-96 overflow-y-auto">
          {recent.length === 0 && <p className="p-4 text-center text-sm text-muted-foreground">{t('Nothing yet.')}</p>}
          {recent.map((notification) => (
            <DropdownMenuItem
              key={notification.id}
              className={cn('flex-col items-start gap-1', !notification.isRead && 'bg-primary/5')}
              onSelect={() => open(notification)}
            >
              <span className={cn('text-sm', !notification.isRead && 'font-semibold')}>{t.message(notification.title)}</span>
              <span className="line-clamp-2 text-xs text-muted-foreground">{t.message(notification.body)}</span>
              <span className="text-xs text-muted-foreground">{formatDateTime(notification.createdAt)}</span>
            </DropdownMenuItem>
          ))}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="justify-center">
          <Link href="/notifications">{t('View all notifications')}</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
