import { api } from './client';
import { toFlatPage, type ApiFlatPage } from './mappers';
import type { Notification, PaginatedResponse } from './types';
import { toQuery } from '@/lib/utils/format';

export const notificationsApi = {
  /** unread: how many there are in all, not only on this page. */
  async list(
    filters: { page?: number; limit?: number; unreadOnly?: boolean } = {},
  ): Promise<PaginatedResponse<Notification> & { unread: number }> {
    const page = await api.get<ApiFlatPage<Notification> & { unread: number }>(`/notifications${toQuery(filters)}`);
    return { ...toFlatPage(page), unread: page.unread };
  },

  async markRead(id: string): Promise<void> {
    await api.patch(`/notifications/${id}/read`, {});
  },

  async markAllRead(): Promise<void> {
    await api.patch('/notifications/read-all', {});
  },
};
