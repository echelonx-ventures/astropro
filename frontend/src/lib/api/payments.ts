import { api } from './client';
import { toFlatPage, type ApiFlatPage } from './mappers';
import type { Checkout, Payment, MyPayment, PaginatedResponse, PaymentGateway, PaymentResult } from './types';
import { toQuery } from '@/lib/utils/format';

export const paymentsApi = {
  /** Gateways that are set up on the server; the page offers only these. */
  async gateways(currency: string): Promise<PaymentGateway[]> {
    return api.get(`/payments/gateways?currency=${currency}`);
  },

  async createCheckout(appointmentId: string, gateway: PaymentGateway): Promise<Checkout> {
    return api.post('/payments/checkout', { appointmentId, gateway });
  },

  /** Lets the server ask the gateway whether the payment went through. */
  async confirm(id: string): Promise<PaymentResult> {
    return api.post(`/payments/${id}/confirm`, {});
  },

  async myPayments(filters: { page?: number; limit?: number } = {}): Promise<PaginatedResponse<MyPayment>> {
    return toFlatPage(await api.get<ApiFlatPage<MyPayment>>(`/payments/my${toQuery(filters)}`));
  },

  async allPayments(filters: { page?: number; limit?: number; status?: string } = {}): Promise<PaginatedResponse<Payment>> {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== undefined && value !== null) {
        params.append(key, String(value));
      }
    });
    return api.get(`/payments?${params.toString()}`);
  },

  async refund(id: string, reason: string): Promise<Payment> {
    return api.post(`/payments/${id}/refund`, { reason });
  },
};
