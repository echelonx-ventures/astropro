'use client';

import { useState } from 'react';
import Link from 'next/link';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { DataView, EmptyState, FilterSelect, PageHeader, Pager } from '@/components/data-view';
import { SiteFooter } from '@/components/layout/site-footer';
import { SiteHeader } from '@/components/layout/site-header';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { notificationsApi } from '@/lib/api';
import { useAction } from '@/lib/hooks/use-action';
import { notificationLink } from '@/lib/notification-link';
import { cn } from '@/lib/utils/cn';
import { formatDateTime } from '@/lib/utils/format';
import { useT } from '@/lib/i18n/use-t';

const PER_PAGE = 20;

export default function NotificationsPage() {
  const t = useT();
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const [show, setShow] = useState('all');
  const query = useQuery({
    queryKey: ['notifications', show, page],
    queryFn: () => notificationsApi.list({ page, limit: PER_PAGE, unreadOnly: show === 'unread' || undefined }),
    placeholderData: keepPreviousData,
    enabled: Boolean(user),
  });
  const markRead = useAction((id: string) => notificationsApi.markRead(id));
  const markAllRead = useAction(() => notificationsApi.markAllRead(), { onSuccess: () => setPage(1) });

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <div className="mx-auto w-full max-w-4xl flex-1 space-y-6 px-4 py-8">
        <PageHeader title={t('Notifications')}>
          <FilterSelect
            label={t('Show')}
            value={show}
            onChange={(value) => {
              setShow(value);
              setPage(1);
            }}
            options={[
              { value: 'all', label: t('All') },
              { value: 'unread', label: t('Unread') },
            ]}
          />
          <Button
            variant="outline"
            disabled={!query.data?.unread || markAllRead.isPending}
            onClick={() => markAllRead.mutate(undefined)}
          >
            {t('Mark all as read')}
          </Button>
        </PageHeader>

        <Card>
          <DataView query={query}>
            {({ items, totalPages }) =>
              items.length === 0 ? (
                <EmptyState title={show === 'unread' ? t('You have read everything') : t('No notifications yet')}>
                  {t('News about your appointments, payments and documents appears here.')}
                </EmptyState>
              ) : (
                <>
                  <ul className="divide-y">
                    {items.map((notification) => {
                      const link = notificationLink(notification, user?.role);
                      const read = () => !notification.isRead && markRead.mutate(notification.id);
                      return (
                        <li
                          key={notification.id}
                          className={cn('flex items-start justify-between gap-4 p-4', !notification.isRead && 'bg-primary/5')}
                        >
                          <div className="min-w-0">
                            <h2 className={cn('text-sm', !notification.isRead && 'font-semibold')}>
                              {link ? (
                                <Link href={link} onClick={read} className="hover:underline">
                                  {t.message(notification.title)}
                                </Link>
                              ) : (
                                t.message(notification.title)
                              )}
                            </h2>
                            <p className="mt-1 break-words text-sm text-muted-foreground">{t.message(notification.body)}</p>
                            <p className="mt-1 text-xs text-muted-foreground">{formatDateTime(notification.createdAt)}</p>
                          </div>
                          {!notification.isRead && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="shrink-0"
                              aria-label={t('Mark "{title}" as read', { title: t.message(notification.title) })}
                              disabled={markRead.isPending}
                              onClick={read}
                            >
                              {t('Mark as read')}
                            </Button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  <Pager page={page} totalPages={totalPages} onChange={setPage} />
                </>
              )
            }
          </DataView>
        </Card>
      </div>
      <SiteFooter />
    </div>
  );
}
