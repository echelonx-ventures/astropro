'use client';

import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import { useAuth } from './auth-provider';
import { toast } from '@/components/ui/use-toast';
import { notificationsApi } from '@/lib/api';
import type { Notification } from '@/lib/api/types';

const WS_URL = process.env.NEXT_PUBLIC_WS_URL || 'http://localhost:3001';
const RECENT = 10;
const FIRST_RETRY_MS = 1000;
const LAST_RETRY_MS = 60_000;

const NotificationContext = createContext<{ recent: Notification[]; unread: number }>({ recent: [], unread: 0 });

/** Loads the newest notifications, and shows new ones the moment they are sent. */
export function NotificationProvider({ children }: { children: ReactNode }) {
  const userId = useAuth().user?.id;
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: ['notifications', 'recent'],
    queryFn: () => notificationsApi.list({ limit: RECENT }),
    enabled: Boolean(userId),
  });

  useEffect(() => {
    if (!userId) return;
    // The httpOnly session cookie goes along with the connection request.
    const socket = io(`${WS_URL}/realtime`, { withCredentials: true, transports: ['websocket', 'polling'] });
    let wasConnected = false;
    let retryMs = FIRST_RETRY_MS;
    let timer: ReturnType<typeof setTimeout>;

    socket.on('connect', () => {
      retryMs = FIRST_RETRY_MS;
      // Catch up on what was sent while there was no connection.
      void queryClient.invalidateQueries(wasConnected ? {} : { queryKey: ['notifications'] });
      wasConnected = true;
    });

    socket.on('notification', ({ type, title, body }: Notification) => {
      // What it is about may be on screen, such as a list of appointments.
      void queryClient.invalidateQueries();
      const isOnScreen = type === 'NEW_MESSAGE' && window.location.pathname === '/messages';
      if (!isOnScreen) toast({ title, description: body });
    });

    // socket.io reconnects by itself after a network failure, but not after a refusal. The server
    // refuses, and ends, connections whose 15-minute session token is over; any API request renews it.
    const retry = () => {
      if (socket.active) return;
      clearTimeout(timer);
      timer = setTimeout(async () => {
        await notificationsApi.list({ limit: 1 }).catch(() => undefined);
        socket.connect();
      }, retryMs);
      retryMs = Math.min(retryMs * 2, LAST_RETRY_MS);
    };
    socket.on('connect_error', retry);
    socket.on('disconnect', retry);

    return () => {
      clearTimeout(timer);
      socket.off();
      socket.disconnect();
    };
  }, [userId, queryClient]);

  const value = { recent: (userId && data?.items) || [], unread: (userId && data?.unread) || 0 };
  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

export const useNotifications = () => useContext(NotificationContext);
