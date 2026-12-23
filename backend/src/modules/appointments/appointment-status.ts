import { BadRequestException } from '@nestjs/common';
import { AppointmentStatus } from '@prisma/client';

/** Parses a status filter: one status or a comma-separated list. */
export function parseAppointmentStatuses(status: string): AppointmentStatus[] {
  const statuses = status.split(',').map((s) => s.trim()).filter(Boolean);
  const unknown = statuses.find((s) => !(s in AppointmentStatus));
  if (unknown) throw new BadRequestException(`Unknown appointment status: ${unknown}`);
  return statuses as AppointmentStatus[];
}
