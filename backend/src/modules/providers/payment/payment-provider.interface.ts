import { ProviderCredentials, ProviderTestResult, ProviderHealthCheck, ProviderMetadata } from '../interfaces/provider.interface';
import { PaymentProviderSubType } from '../enums/provider.enums';

export interface PaymentIntent {
  id?: string;
  amount: number;
  currency: string;
  description?: string;
  customerId?: string;
  paymentMethodId?: string;
  paymentMethodTypes?: string[];
  metadata?: Record<string, any>;
  returnUrl?: string;
  cancelUrl?: string;
  captureMethod?: 'automatic' | 'manual';
  confirmationMethod?: 'automatic' | 'manual';
  setupFutureUsage?: 'off_session' | 'on_session';
}

export interface PaymentResult {
  success: boolean;
  paymentId?: string;
  clientSecret?: string;
  redirectUrl?: string;
  status: PaymentStatus;
  error?: PaymentError;
  providerResponse?: Record<string, any>;
  amountReceived?: number;
  fees?: { amount: number; currency: string };
}

export interface PaymentRefund {
  id?: string;
  paymentId: string;
  amount?: number;
  reason?: 'duplicate' | 'fraudulent' | 'requested_by_customer' | 'other';
  metadata?: Record<string, any>;
}

export interface RefundResult {
  success: boolean;
  refundId?: string;
  status: RefundStatus;
  error?: PaymentError;
  providerResponse?: Record<string, any>;
}

export interface CustomerData {
  id?: string;
  email: string;
  name?: string;
  phone?: string;
  metadata?: Record<string, any>;
  paymentMethodId?: string;
}

export interface PaymentMethod {
  id?: string;
  type: 'card' | 'bank_transfer' | 'wallet' | 'upi' | 'other';
  card?: {
    brand: string;
    last4: string;
    expMonth: number;
    expYear: number;
    funding?: 'credit' | 'debit' | 'prepaid';
  };
  billingDetails?: {
    name?: string;
    email?: string;
    phone?: string;
    address?: Address;
  };
}

export interface Address {
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
}

export interface WebhookEvent {
  id: string;
  type: string;
  payload: Record<string, any>;
  signature?: string;
  timestamp: Date;
}

export type PaymentStatus =
  | 'requires_payment_method'
  | 'requires_confirmation'
  | 'requires_action'
  | 'processing'
  | 'requires_capture'
  | 'succeeded'
  | 'canceled'
  | 'failed';

export type RefundStatus = 'pending' | 'succeeded' | 'failed' | 'canceled';

export interface PaymentError {
  code: string;
  message: string;
  param?: string;
  type: 'card_error' | 'validation_error' | 'api_error' | 'idempotency_error';
}

export interface PaymentProvider extends BasePaymentProvider {
  readonly subType: PaymentProviderSubType;

  /**
   * Create payment intent
   */
  createPaymentIntent(intent: PaymentIntent): Promise<PaymentResult>;

  /**
   * Confirm payment intent
   */
  confirmPaymentIntent(paymentId: string, paymentMethodId?: string): Promise<PaymentResult>;

  /**
   * Capture payment (for manual capture)
   */
  capturePayment(paymentId: string, amount?: number): Promise<PaymentResult>;

  /**
   * Cancel payment intent
   */
  cancelPaymentIntent(paymentId: string): Promise<PaymentResult>;

  /**
   * Refund payment
   */
  refundPayment(refund: PaymentRefund): Promise<RefundResult>;

  /**
   * Get payment details
   */
  getPayment(paymentId: string): Promise<PaymentResult>;

  /**
   * List payments
   */
  listPayments(filters?: PaymentFilters): Promise<PaymentListResult>;

  /**
   * Customer management
   */
  createCustomer(customer: CustomerData): Promise<CustomerResult>;
  getCustomer(customerId: string): Promise<CustomerResult>;
  updateCustomer(customerId: string, data: Partial<CustomerData>): Promise<CustomerResult>;
  deleteCustomer(customerId: string): Promise<void>;

  /**
   * Payment methods
   */
  attachPaymentMethod(customerId: string, paymentMethodId: string): Promise<PaymentMethodResult>;
  detachPaymentMethod(paymentMethodId: string): Promise<void>;
  listPaymentMethods(customerId: string, type?: string): Promise<PaymentMethod[]>;

  /**
   * Webhook handling
   */
  constructWebhookEvent(payload: string | Buffer, signature: string): WebhookEvent;
  handleWebhookEvent(event: WebhookEvent): Promise<WebhookHandlingResult>;

  /**
   * Get supported payment methods
   */
  getSupportedPaymentMethods(): Promise<string[]>;

  /**
   * Calculate fees
   */
  calculateFees(amount: number, currency: string, paymentMethod?: string): Promise<FeeCalculation>;
}

export interface PaymentFilters {
  customerId?: string;
  status?: PaymentStatus[];
  dateRange?: { from: Date; to: Date };
  limit?: number;
  offset?: number;
}

export interface PaymentListResult {
  payments: PaymentResult[];
  total: number;
  hasMore: boolean;
}

export interface CustomerResult {
  success: boolean;
  customerId?: string;
  error?: PaymentError;
  providerResponse?: Record<string, any>;
}

export interface PaymentMethodResult {
  success: boolean;
  paymentMethod?: PaymentMethod;
  error?: PaymentError;
}

export interface WebhookHandlingResult {
  processed: boolean;
  actionTaken?: string;
  error?: string;
}

export interface FeeCalculation {
  amount: number;
  currency: string;
  fee: number;
  netAmount: number;
  breakdown?: FeeBreakdown[];
}

export interface FeeBreakdown {
  type: string;
  amount: number;
  description: string;
}

export interface BasePaymentProvider {
  readonly id: string;
  readonly type: 'payment';
  readonly displayName: string;

  initialize(credentials: ProviderCredentials, config?: Record<string, any>): Promise<void>;
  test(): Promise<ProviderTestResult>;
  healthCheck(): Promise<ProviderHealthCheck>;
  getMetadata(): ProviderMetadata;
  shutdown(): Promise<void>;
  validateCredentials(credentials: ProviderCredentials): { valid: boolean; errors: string[] };
}