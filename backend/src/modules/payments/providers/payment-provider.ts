import { IncomingHttpHeaders } from 'http';
import { Payment, PaymentGateway, PaymentMethod, Prisma } from '@prisma/client';

export interface CheckoutRequest {
  payment: Payment;
  description: string;
  customerEmail: string;
  /** Where the gateway sends the customer back to. */
  successUrl: string;
  cancelUrl: string;
}

/** What the website needs to let the customer pay. */
export interface CheckoutAction {
  /** Send the customer to this gateway page (Stripe, PayPal). */
  redirectUrl?: string;
  /** Open Razorpay's checkout window with these values. */
  razorpay?: { keyId: string; orderId: string; amount: number; currency: string };
}

export interface CreatedCheckout {
  /** The gateway's id for this checkout, stored as payment.gatewayPaymentId. */
  externalId: string;
  action: CheckoutAction;
}

export type GatewayState =
  /** The money has been taken. chargeId is what a refund needs. */
  | { status: 'paid'; chargeId: string; amount: Prisma.Decimal; currency: string }
  /** Not paid yet. No action means the gateway is still processing. */
  | { status: 'open'; action?: CheckoutAction }
  /** Can no longer be paid. */
  | { status: 'closed'; reason: string };

export interface GatewayEvent {
  id: string;
  type: string;
  externalId?: string;
  paymentId?: string;
}

/**
 * One payment gateway. The gateway is always asked for the state of a payment;
 * neither the browser nor the content of a webhook is taken as proof of it.
 */
export interface PaymentProvider {
  readonly gateway: PaymentGateway;
  readonly method: PaymentMethod;
  isConfigured(): boolean;
  /** Left out where the gateway takes nearly all currencies; it refuses the others itself. */
  supports?(currency: string): boolean;
  createCheckout(request: CheckoutRequest): Promise<CreatedCheckout>;
  getState(payment: Payment): Promise<GatewayState>;
  /** Refunds the whole charge. Resolves when it was already refunded, throws on failure. */
  refund(payment: Payment, chargeId: string): Promise<void>;
  /** Resolves null when the signature does not check out. */
  readWebhook(rawBody: Buffer, headers: IncomingHttpHeaders): Promise<GatewayEvent | null>;
}
