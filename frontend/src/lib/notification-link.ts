import type { Notification } from '@/lib/api/types';

/** The page a notification is about, if there is one. */
export function notificationLink({ type, data }: Pick<Notification, 'type' | 'data'>, role?: string): string | null {
  if (data.appointmentId) {
    return `${role === 'CONSULTANT' ? '/consultant' : ''}/appointments/${data.appointmentId}`;
  }
  if (data.conversationId) return '/messages';
  if (data.documentId) return '/documents';
  if (data.payoutId) return '/consultant/earnings';
  if (data.reviewId) return '/consultant/reviews';
  if (data.kycId || type === 'CONSULTANT_REJECTED') return '/consultant/onboarding';
  if (type === 'CONSULTANT_VERIFIED') return '/consultant/dashboard';
  if (type === 'TENANT_INVITATION') return '/tenants';
  return null;
}
