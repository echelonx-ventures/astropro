import { api } from './client';
import type { Consultant, PaginatedResponse, ConsultantFilters, ConsultantAvailability, CalendarExportResponse, CalendarExportParams } from './types';

// Dashboard types
interface DashboardOverview {
  consultant: {
    id: string;
    verificationStatus: string;
    isAvailable: boolean;
    ratingAvg: number;
    ratingCount: number;
    totalConsultations: number;
    consultationFee: number;
    currency: string;
  };
  appointments: {
    upcoming: number;
    total: number;
    completed: number;
    thisMonth: number;
    lastMonth: number;
    pending: number;
  };
  earnings: {
    total: number;
    thisMonth: number;
    lastMonth: number;
    pending: number;
    currency: string;
  };
  recentReviews: Array<{
    id: string;
    rating: number;
    title: string | null;
    comment: string | null;
    createdAt: string;
    user: {
      firstName: string;
      lastName: string;
      avatarUrl: string | null;
    };
    appointment: {
      scheduledAt: string;
    };
  }>;
}

interface AppointmentFilters {
  page?: number;
  limit?: number;
  status?: string;
  fromDate?: string;
  toDate?: string;
}

interface Appointment {
  id: string;
  bookingReference: string;
  scheduledAt: string;
  durationMinutes: number;
  status: string;
  meetingUrl: string | null;
  amountCharged: number;
  user: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    avatarUrl: string | null;
    timezone: string;
  };
  payment: {
    id: string;
    status: string;
    amount: number;
    consultantEarning: number;
    currency: string;
    paidAt: string;
  } | null;
}

// Backend returns pagination nested, transform to flat PaginatedResponse
interface BackendPaginatedResponse<T> {
  items: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

function transformPaginatedResponse<T>(backendResponse: BackendPaginatedResponse<T>): PaginatedResponse<T> {
  return {
    items: backendResponse.items,
    total: backendResponse.pagination.total,
    page: backendResponse.pagination.page,
    limit: backendResponse.pagination.limit,
    totalPages: backendResponse.pagination.totalPages,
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
    return api.get(`/consultants?${params.toString()}`);
  },

  async findById(id: string): Promise<Consultant> {
    return api.get(`/consultants/${id}`);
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

  async create(data: {
    displayName: string;
    bio: string;
    domain: 'LEGAL' | 'ASTROLOGY' | 'MEDICAL' | 'EDUCATION';
    specialties: string[];
    languages: string[];
    pricePerMinute: number;
    currency: string;
    timezone: string;
    documents?: string[];
  }): Promise<{ id: string; verificationStatus: string; message: string }> {
    return api.post('/consultants', data);
  },

  async update(id: string, data: Partial<{
    displayName: string;
    bio: string;
    specialties: string[];
    languages: string[];
    pricePerMinute: number;
    currency: string;
    timezone: string;
    avatarUrl: string;
  }>): Promise<Consultant> {
    return api.patch(`/consultants/me`, data);
  },

  async updateAvailability(
    id: string,
    availability: Array<{
      dayOfWeek: number;
      startTime: string;
      endTime: string;
    }>,
    exceptions: Array<{
      date: string;
      isAvailable: boolean;
      reason?: string;
    }>
  ): Promise<void> {
    await api.patch('/consultants/me/availability', { availability, exceptions });
  },

  async getConsultantAvailability(consultantId: string): Promise<{
    availability: Array<{ dayOfWeek: number; startTime: string; endTime: string; isAvailable: boolean }>;
    exceptions: Array<{ date: string; isAvailable: boolean; reason?: string }>;
  }> {
    const response = await api.get<{ data: {
      availability: Array<{ dayOfWeek: number; startTime: string; endTime: string; isAvailable: boolean }>;
      exceptions: Array<{ date: string; isAvailable: boolean; reason?: string }>;
    } }>(`/consultants/me/availability`);
    return response.data;
  },

  // Consultant Dashboard endpoints
  async getDashboardOverview(): Promise<DashboardOverview> {
    const response = await api.get<{ data: DashboardOverview }>('/consultants/me/dashboard');
    return response.data;
  },

  async getConsultantAppointments(params: AppointmentFilters = {}): Promise<PaginatedResponse<Appointment>> {
    const searchParams = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        searchParams.append(key, String(value));
      }
    });
    const response = await api.get<{ data: BackendPaginatedResponse<Appointment> }>(`/consultants/me/appointments?${searchParams.toString()}`);
    return transformPaginatedResponse(response.data);
  },

  async getConsultantEarnings(params: { page?: number; limit?: number; fromDate?: string; toDate?: string } = {}): Promise<PaginatedResponse<{
    id: string;
    amount: number;
    consultantEarning: number;
    currency: string;
    status: string;
    paidAt: string | null;
    appointment: {
      id: string;
      bookingReference: string;
      scheduledAt: string;
      user: { firstName: string; lastName: string };
    };
  }>> {
    const searchParams = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        searchParams.append(key, String(value));
      }
    });
    const response = await api.get<{ data: BackendPaginatedResponse<any> }>(`/consultants/me/earnings?${searchParams.toString()}`);
    return transformPaginatedResponse(response.data);
  },

  async getConsultantReviews(params: { page?: number; limit?: number; rating?: number } = {}): Promise<PaginatedResponse<{
    id: string;
    rating: number;
    title: string | null;
    comment: string | null;
    createdAt: string;
    user: { firstName: string; lastName: string; avatarUrl: string | null };
    appointment: { scheduledAt: string };
    response?: { comment: string; createdAt: string };
  }>> {
    const searchParams = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        searchParams.append(key, String(value));
      }
    });
    const response = await api.get<{ data: BackendPaginatedResponse<any> }>(`/consultants/me/reviews?${searchParams.toString()}`);
    return transformPaginatedResponse(response.data);
  },

  async getConsultantPayouts(params: { page?: number; limit?: number } = {}): Promise<PaginatedResponse<{
    id: string;
    amount: number;
    currency: string;
    status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
    bankDetails: any;
    createdAt: string;
    processedAt: string | null;
  }>> {
    const searchParams = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        searchParams.append(key, String(value));
      }
    });
    const response = await api.get<{ data: BackendPaginatedResponse<any> }>(`/consultants/me/payouts?${searchParams.toString()}`);
    return transformPaginatedResponse(response.data);
  },

  async requestPayout(amount: number, bankDetails: any): Promise<{ id: string; amount: number; currency: string; status: string }> {
    return api.post('/consultants/me/payout', { amount, bankDetails });
  },

  async respondToReview(reviewId: string, comment: string): Promise<void> {
    await api.post(`/consultants/me/reviews/${reviewId}/respond`, { comment });
  },

  // Calendar Export
  async exportCalendar(params: CalendarExportParams = {}): Promise<CalendarExportResponse> {
    const searchParams = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        searchParams.append(key, String(value));
      }
    });
    return api.get(`/consultants/me/calendar/export?${searchParams.toString()}`);
  },

  // Admin endpoints
  async getPending(filters: { page?: number; limit?: number } = {}): Promise<PaginatedResponse<Consultant>> {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        params.append(key, String(value));
      }
    });
    return api.get(`/consultants/pending?${params.toString()}`);
  },

  async verify(id: string, notes?: string): Promise<Consultant> {
    return api.post(`/consultants/${id}/verify`, { notes });
  },

  async reject(id: string, reason: string): Promise<Consultant> {
    return api.post(`/consultants/${id}/reject`, { reason });
  },

  /** Create a review for a completed appointment with this consultant. */
  async createReview(
    consultantId: string,
    data: { appointmentId: string; rating: number; title?: string; comment?: string },
  ): Promise<{ id: string; rating: number }> {
    return api.post(`/consultants/${consultantId}/reviews`, data);
  },
};