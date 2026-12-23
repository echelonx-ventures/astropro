import type { Appointment } from './api/types';

/** Will the customer get their money back if they cancel now? Null when nothing was paid. The server decides. */
export function refundIfCancelled(
  appointment: Pick<Appointment, 'status' | 'scheduledAt' | 'refundWindowClosedAt' | 'consultant'>,
  now = Date.now(),
): boolean | null {
  if (appointment.status !== 'CONFIRMED') return null;
  if (appointment.refundWindowClosedAt) return false;
  const hoursLeft = (new Date(appointment.scheduledAt).getTime() - now) / 3_600_000;
  return hoursLeft >= (appointment.consultant?.cancellationPolicyHours ?? 24);
}
