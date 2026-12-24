import { api } from './client';
import { toConsultant, toPage, type ApiPage } from './mappers';
import { toQuery } from '@/lib/utils/format';
import type {
  Application,
  ApplicationInput,
  AvailabilityException,
  AvailabilityWindow,
  BankDetails,
  CalendarExportResponse,
  Consultant,
  ConsultantAppointment,
  ConsultantAvailability,
  ConsultantDashboard,
  ConsultantFilters,
  Earning,
  IdentityDocument,
  KycDocumentType,
  PaginatedResponse,
  Payout,
  Review,
} from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */

export function toConsultantAppointment(raw: any): ConsultantAppointment {
  return {
    ...raw,
    amountCharged: Number(raw.amountCharged),
    payment: raw.payment && {
      ...raw.payment,
      amount: Number(raw.payment.amount),
      consultantEarning: Number(raw.payment.consultantEarning),
    },
  };
}

export const consultantsApi = {
  async findAll(filters: ConsultantFilters = {}): Promise<PaginatedResponse<Consultant>> {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        params.append(key, String(value));
      }
    });
    return toPage(await api.get<ApiPage<unknown>>(`/consultants?${params.toString()}`), toConsultant);
  },

  async findById(id: string): Promise<Consultant> {
    return toConsultant(await api.get(`/consultants/${id}`));
  },

  async getAvailability(
    id: string,
    startDate: string,
    endDate: string,
    userTimezone = 'UTC'
  ): Promise<ConsultantAvailability> {
    const params = new URLSearchParams({
      startDate,
      endDate,
      userTimezone,
    });
    return api.get(`/consultants/${id}/availability?${params.toString()}`);
  },

  /** Applies as a consultant, or sends a rejected application again. */
  async apply(data: ApplicationInput): Promise<void> {
    await api.post('/consultants', data);
  },

  /** null for someone who never applied. */
  async getApplication(): Promise<Application | null> {
    return api.get('/consultants/me/application');
  },

  async submitIdentityDocument(
    file: File,
    documentType: KycDocumentType,
    documentNumber: string,
  ): Promise<IdentityDocument[]> {
    const form = new FormData();
    form.append('documentType', documentType);
    form.append('documentNumber', documentNumber);
    form.append('file', file);
    return api.upload('/consultants/me/identity-documents', form);
  },

  async getOwnAvailability(): Promise<{
    timezone: string;
    availability: AvailabilityWindow[];
    exceptions: AvailabilityException[];
  }> {
    return api.get('/consultants/me/availability');
  },

  async updateAvailability(data: {
    timezone: string;
    availability: AvailabilityWindow[];
    exceptions: AvailabilityException[];
  }): Promise<void> {
    await api.patch('/consultants/me/availability', data);
  },

  async setAvailable(isAvailable: boolean): Promise<void> {
    await api.patch('/consultants/me', { isAvailable });
  },

  async setPrice(price: { consultationFee: number; currency: string }): Promise<void> {
    await api.patch('/consultants/me', price);
  },

  async getDashboard(): Promise<ConsultantDashboard> {
    return api.get('/consultants/me/dashboard');
  },

  async getAppointments(
    filters: { page?: number; limit?: number; status?: string; search?: string; fromDate?: string; toDate?: string } = {},
  ): Promise<PaginatedResponse<ConsultantAppointment>> {
    return toPage(
      await api.get<ApiPage<unknown>>(`/consultants/me/appointments${toQuery(filters)}`),
      toConsultantAppointment,
    );
  },

  async getEarnings(
    filters: { page?: number; fromDate?: string; toDate?: string } = {},
  ): Promise<PaginatedResponse<Earning>> {
    return toPage(await api.get<ApiPage<any>>(`/consultants/me/earnings${toQuery(filters)}`), (payment) => ({
      ...payment,
      amount: Number(payment.amount),
      platformFee: Number(payment.platformFee),
      consultantEarning: Number(payment.consultantEarning),
    }));
  },

  async getReviews(
    filters: { page?: number; rating?: string } = {},
  ): Promise<PaginatedResponse<Review> & { ratingCounts: Record<string, number> }> {
    const page = await api.get<ApiPage<Review> & { ratingCounts: Record<string, number> }>(
      `/consultants/me/reviews${toQuery(filters)}`,
    );
    return { ...toPage(page), ratingCounts: page.ratingCounts };
  },

  async respondToReview(reviewId: string, comment: string): Promise<void> {
    await api.post(`/consultants/me/reviews/${reviewId}/respond`, { comment });
  },

  async getPayouts(filters: { page?: number } = {}): Promise<PaginatedResponse<Payout>> {
    return toPage(await api.get<ApiPage<Payout>>(`/consultants/me/payouts${toQuery(filters)}`));
  },

  async requestPayout(data: { amount: number; currency: string; bankDetails: BankDetails }): Promise<void> {
    await api.post('/consultants/me/payout', data);
  },

  async exportCalendar(): Promise<CalendarExportResponse> {
    return api.get('/consultants/me/calendar/export');
  },

  /** Create a review for a completed appointment with this consultant. */
  async createReview(
    consultantId: string,
    data: { appointmentId: string; rating: number; title?: string; comment?: string },
  ): Promise<{ id: string; rating: number }> {
    return api.post(`/consultants/${consultantId}/reviews`, data);
  },
};