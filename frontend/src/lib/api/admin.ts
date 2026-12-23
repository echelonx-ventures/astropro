import { api } from './client';
import { toPage, type ApiPage } from './mappers';
import { toQuery } from '@/lib/utils/format';
import type {
  AdminOverview,
  AdminPayment,
  AdminPayout,
  AdminPayoutDetails,
  AdminUser,
  AuditLog,
  KycRecord,
  PaginatedResponse,
  PendingConsultant,
  SettingGroup,
  SettingValue,
} from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */

interface ListFilters {
  page?: number;
  search?: string;
  status?: string;
}

async function list<T>(path: string, filters: object, map?: (item: any) => T): Promise<PaginatedResponse<T>> {
  return toPage<any, T>(await api.get<ApiPage<any>>(`${path}${toQuery(filters)}`), map);
}

export const adminApi = {
  getOverview: () => api.get<AdminOverview>('/admin/overview'),

  // Applications
  listPendingConsultants: (filters: { page?: number }) =>
    list<PendingConsultant>('/consultants/pending', filters, ({ specialties, user, ...consultant }) => ({
      ...consultant,
      consultationFee: Number(consultant.consultationFee),
      specialties: specialties.map((s: { name: string }) => s.name),
      user,
      documents: user.kycRecords,
    })),
  verifyConsultant: (id: string, notes?: string) => api.post(`/consultants/${id}/verify`, { notes: notes || undefined }),
  rejectConsultant: (id: string, reason: string) => api.post(`/consultants/${id}/reject`, { reason }),

  // Documents
  listDocuments: (filters: ListFilters & { documentType?: string }) => list<KycRecord>('/admin/kyc', filters),
  /** Decrypted for this look only; the look is written to the audit log. */
  getDocumentFile: (id: string) => api.file(`/admin/kyc/${id}/file`),
  approveDocument: (id: string, reviewNotes?: string) =>
    api.post(`/admin/kyc/${id}/approve`, { reviewNotes: reviewNotes || undefined }),
  rejectDocument: (id: string, reviewNotes: string) => api.post(`/admin/kyc/${id}/reject`, { reviewNotes }),

  // Users
  listUsers: (filters: ListFilters & { role?: string }) => list<AdminUser>('/admin/users', filters),
  setUserStatus: (id: string, status: 'ACTIVE' | 'SUSPENDED', reason?: string) =>
    api.patch(`/admin/users/${id}/status`, { status, reason: reason || undefined }),
  deleteUser: (id: string) => api.delete(`/admin/users/${id}`),

  // Payments
  listPayments: (filters: ListFilters & { gateway?: string }) =>
    list<AdminPayment>('/admin/payments', filters, (payment) => ({ ...payment, amount: Number(payment.amount) })),
  refundPayment: (id: string, reason: string) => api.post(`/admin/payments/${id}/refund`, { reason }),

  // Payouts
  listPayouts: (filters: ListFilters) => list<AdminPayout>('/admin/payouts', filters),
  getPayout: (id: string) => api.get<AdminPayoutDetails>(`/admin/payouts/${id}`),
  approvePayout: (id: string) => api.post(`/admin/payouts/${id}/process`, {}),
  completePayout: (id: string) => api.post(`/admin/payouts/${id}/complete`, {}),
  cancelPayout: (id: string, reason: string) => api.post(`/admin/payouts/${id}/cancel`, { reason }),

  listAuditLogs: (filters: ListFilters & { fromDate?: string; toDate?: string }) =>
    list<AuditLog>('/admin/audit-logs', filters),

  previewEmails: () =>
    api.get<{ templates: Array<{ templateName: string; html: string; error?: string }> }>(
      '/admin/emails/preview?format=json',
    ),

  // Settings
  getSettings: () => api.get<SettingGroup[]>('/admin/settings'),
  /** null removes what was saved. */
  updateSettings: (changes: Record<string, SettingValue>) => api.patch<SettingGroup[]>('/admin/settings', { changes }),
  testService: (id: string) => api.post<{ ok: boolean; message: string }>(`/admin/settings/test/${id}`, {}),
};
