import { api } from './client';
import { toAppointment, toPage, type ApiPage } from './mappers';
import { toConsultantAppointment } from './consultants';
import type { Appointment, AppointmentFilters, ConsultantAppointmentDetails, PaginatedResponse } from './types';

export const appointmentsApi = {
  async create(data: {
    consultantId: string;
    scheduledAt: string;
    timezone: string;
    notes?: string;
    /** To the questions of the field, in their order. */
    answers?: string[];
  }): Promise<Appointment> {
    return toAppointment(await api.post('/appointments', data));
  },

  async findAll(filters: AppointmentFilters = {}): Promise<PaginatedResponse<Appointment>> {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        params.append(key, String(value));
      }
    });
    return toPage(await api.get<ApiPage<unknown>>(`/appointments?${params.toString()}`), toAppointment);
  },

  async findById(id: string): Promise<Appointment> {
    return toAppointment(await api.get(`/appointments/${id}`));
  },

  async cancel(id: string, reason: string, requestRefund = true): Promise<{ refund: 'REFUNDED' | 'PROCESSING' | 'NONE' }> {
    return api.post(`/appointments/${id}/cancel`, { reason, requestRefund });
  },

  async reschedule(id: string, newScheduledAt: string, timezone: string, reason: string): Promise<Appointment> {
    return toAppointment(await api.patch(`/appointments/${id}/reschedule`, { newScheduledAt, timezone, reason }));
  },

  /** A personal link to the video room, for either side. */
  async getMeeting(id: string): Promise<{ meetingUrl: string; isHost: boolean }> {
    return api.get(`/appointments/meeting/${id}`);
  },

  // The consultant's side of an appointment

  async getAsConsultant(id: string): Promise<ConsultantAppointmentDetails> {
    return toConsultantAppointment(await api.get(`/appointments/consultant/${id}`)) as ConsultantAppointmentDetails;
  },

  async saveConsultantNotes(id: string, notes: string): Promise<void> {
    await api.patch(`/appointments/consultant/${id}/notes`, { notes });
  },

  async finish(id: string, outcome: 'complete' | 'no-show'): Promise<void> {
    await api.post(`/appointments/consultant/${id}/${outcome}`, {});
  },

  async cancelAsConsultant(id: string, reason: string): Promise<{ refund: 'REFUNDED' | 'PROCESSING' | 'NONE' }> {
    return api.post(`/appointments/consultant/${id}/cancel`, { reason });
  },
};
