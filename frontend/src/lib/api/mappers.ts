import type { Appointment, Consultant, PaginatedResponse } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * The API sends decimals as strings, nests names under `user` on some routes
 * and wraps paging in `pagination`. Pages use the shapes in types.ts, and these
 * functions are the one place that translates between the two.
 */
export interface ApiPage<T> {
  items: T[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export function toPage<T, R = T>(page: ApiPage<T>, map: (item: T) => R = (item) => item as unknown as R): PaginatedResponse<R> {
  return { items: page.items.map(map), ...page.pagination };
}

/** Payments and documents send their paging next to the items instead. */
export interface ApiFlatPage<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  pages: number;
}

export function toFlatPage<T>({ pages, ...page }: ApiFlatPage<T>): PaginatedResponse<T> {
  return { ...page, totalPages: pages };
}

export function toConsultant(raw: any): Consultant {
  const person = raw.user ?? raw;
  return {
    id: raw.id,
    userId: raw.userId,
    displayName: [person.firstName, person.lastName].filter(Boolean).join(' ') || 'Consultant',
    tagline: raw.tagline ?? null,
    bio: raw.bio ?? null,
    domain: raw.domain,
    specialties: (raw.specialties ?? []).map((s: string | { name: string }) => (typeof s === 'string' ? s : s.name)),
    yearsOfExperience: raw.yearsOfExperience ?? null,
    consultationFee: Number(raw.consultationFee ?? 0),
    appointmentDurationMinutes: raw.appointmentDurationMinutes ?? 30,
    cancellationPolicyHours: raw.cancellationPolicyHours,
    currency: raw.currency,
    ratingAvg: Number(raw.ratingAvg ?? 0),
    ratingCount: raw.ratingCount ?? 0,
    verificationStatus: raw.verificationStatus,
    isAvailable: raw.isAvailable ?? false,
    timezone: person.timezone ?? 'UTC',
    avatarUrl: person.avatarUrl ?? null,
  };
}

export function toAppointment(raw: any): Appointment {
  return {
    ...raw,
    timezone: raw.timezoneUser,
    price: Number(raw.amountCharged ?? 0),
    notes: raw.notes ?? null,
    consultant: raw.consultant && toConsultant(raw.consultant),
  };
}
