import type { Notification } from '@/lib/api/types';

/** The page a notification is about, if there is one. */
export function notificationLink({ type: name, data }: Pick<Notification, 'type' | 'data'>, role?: string): string | null {
  const type = name.toLowerCase(); // Older ones are in capitals.
  if (data.appointmentId) {
    return `${role === 'CONSULTANT' ? '/consultant' : ''}/appointments/${data.appointmentId}`;
  }
  if (data.conversationId) return '/messages';
  if (data.documentId) return '/documents';
  if (data.payoutId) return '/consultant/earnings';
  if (data.reviewId) return '/consultant/reviews';
  if (data.kycId || type === 'consultant_rejected') return '/consultant/onboarding';
  if (type === 'consultant_verified') return '/consultant/dashboard';
  if (type === 'tenant_invitation') return '/tenants';
  return null;
}
