'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/components/providers/auth-provider';
import { notificationsApi } from '@/lib/api';
import type { Notification, PaginatedResponse, NotificationFilters } from '@/lib/api/types';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Loader2, Bell, Check, X, Filter, ChevronLeft, ChevronRight } from 'lucide-react';
import { Separator } from '@/components/ui/separator';
import { format, formatDistanceToNow } from 'date-fns';
import { toast } from '@/components/ui/use-toast';
import { cn } from '@/lib/utils/cn';
import { SiteFooter } from '@/components/layout/site-footer';

export default function NotificationsPage() {
  const { user, isLoading: authLoading } = useAuth();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(20);
  const [totalPages, setTotalPages] = useState(0);
  const [filters, setFilters] = useState<NotificationFilters>({
    page: 1,
    limit: 20,
  });

  useEffect(() => {
    if (!authLoading && !user) {
      // Middleware will redirect
    }
  }, [user, authLoading]);

  useEffect(() => {
    if (user) {
      fetchNotifications();
    }
  }, [user, page, filters.isRead]);

  const fetchNotifications = async () => {
    try {
      setIsLoading(true);
      const data = await notificationsApi.list({ ...filters, page, limit });
      setNotifications(data.items);
      setTotal(data.total);
      setTotalPages(data.totalPages);
    } catch (error) {
      console.error('Failed to fetch notifications:', error);
      toast({ title: 'Error', description: 'Failed to load notifications', variant: 'destructive' });
    } finally {
      setIsLoading(false);
    }
  };

  const handleMarkRead = async (id: string) => {
    try {
      await notificationsApi.markRead(id);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    } catch (error) {
      toast({ title: 'Error', description: 'Failed to mark as read', variant: 'destructive' });
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await notificationsApi.markAllRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch (error) {
      toast({ title: 'Error', description: 'Failed to mark all as read', variant: 'destructive' });
    }
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  if (authLoading) {
    return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  }

  if (!user) {
    return null;
  }

  const typeColors: Record<string, string> = {
    appointment: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-100',
    payment: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100',
    document: 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-100',
    review: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-100',
    system: 'bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-100',
  };

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4">
          <a href="/user" className="flex items-center gap-2 text-sm text-muted-foreground hover:underline">
            <Bell className="h-4 w-4" />
            Back to Dashboard
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-4xl flex-1 px-4 py-8 w-full">
        <div className="w-full">
          <div className="flex items-center justify-between mb-8">
            <div>
              <h1 className="text-3xl font-bold">Notifications</h1>
              <p className="text-muted-foreground mt-2">Stay updated with your account activity</p>
            </div>
            {unreadCount > 0 && (
              <Button onClick={handleMarkAllRead} variant="outline">
                <Check className="h-4 w-4 mr-2" />
                Mark all read ({unreadCount})
              </Button>
            )}
          </div>

          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle>All Notifications</CardTitle>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm">
                      <Filter className="h-4 w-4 mr-2" />
                      Filter
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuLabel>Filter by status</DropdownMenuLabel>
                    <DropdownMenuItem onClick={() => { setFilters({...filters, isRead: undefined}); fetchNotifications(); }}>
                      All
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => { setFilters({...filters, isRead: false}); fetchNotifications(); }}>
                      Unread
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => { setFilters({...filters, isRead: true}); fetchNotifications(); }}>
                      Read
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel>Filter by type</DropdownMenuLabel>
                    <DropdownMenuItem onClick={() => { setFilters({...filters, type: undefined}); fetchNotifications(); }}>
                      All types
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => { setFilters({...filters, type: 'appointment'}); fetchNotifications(); }}>
                      Appointments
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => { setFilters({...filters, type: 'payment'}); fetchNotifications(); }}>
                      Payments
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => { setFilters({...filters, type: 'document'}); fetchNotifications(); }}>
                      Documents
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </CardHeader>
            <CardContent className="pt-0">
              {isLoading ? (
                <div className="space-y-4">
                  {[...Array(5)].map((_, i) => (
                    <div key={i} className="animate-pulse p-4 bg-muted rounded-lg h-20" />
                  ))}
                </div>
              ) : notifications.length === 0 ? (
                <div className="py-12 text-center">
                  <Bell className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
                  <h3 className="text-lg font-semibold mb-2">No notifications</h3>
                  <p className="text-muted-foreground">You're all caught up!</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {notifications.map((notification) => (
                    <div
                      key={notification.id}
                      className={cn(
                        'p-4 rounded-lg border transition-colors',
                        !notification.isRead ? 'bg-primary/5 border-primary/20' : 'bg-card border-border'
                      )}
                    >
                      <div className="flex items-start gap-4">
                        <div
                          className={cn(
                            'p-2 rounded-lg flex-shrink-0',
                            typeColors[notification.type] || 'bg-muted'
                          )}
                        >
                          <Bell className="h-5 w-5" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-4">
                            <div>
                              <h3 className={cn('font-medium', !notification.isRead && 'font-semibold')}>
                                {notification.title}
                              </h3>
                              <p className="text-sm text-muted-foreground mt-1">{notification.body}</p>
                              <div className="flex items-center gap-3 mt-2 text-xs text-muted-foreground">
                                <Badge variant="outline" className={cn('text-xs', typeColors[notification.type])}>
                                  {notification.type}
                                </Badge>
                                <span>{formatDistanceToNow(new Date(notification.createdAt), { addSuffix: true })}</span>
                              </div>
                            </div>
                            {!notification.isRead && (
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleMarkRead(notification.id)}
                                className="text-primary hover:bg-primary/10"
                              >
                                <Check className="h-4 w-4" />
                              </Button>
                            )}
                          </div>
                          {notification.data && Object.keys(notification.data).length > 0 && (
                            <details className="mt-3">
                              <summary className="text-xs text-muted-foreground cursor-pointer">Show details</summary>
                              <pre className="mt-2 text-xs bg-muted p-2 rounded overflow-auto">
                                {JSON.stringify(notification.data, null, 2)}
                              </pre>
                            </details>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {totalPages > 1 && (
                <div className="flex items-center justify-center gap-2 mt-6 pt-4 border-t">
                  <Button variant="outline" size="sm" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}>
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <span className="px-4 text-sm">Page {page} of {totalPages} ({total} notifications)</span>
                  <Button variant="outline" size="sm" onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}>
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}