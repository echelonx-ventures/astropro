import { createHash, createHmac, timingSafeEqual } from 'crypto';
import { IncomingHttpHeaders } from 'http';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Payment, PaymentGateway, PaymentMethod } from '@prisma/client';
import Razorpay = require('razorpay');
import { fromMinorUnits, toMinorUnits } from '../money';
import {
  CheckoutAction,
  CheckoutRequest,
  CreatedCheckout,
  GatewayEvent,
  GatewayState,
  PaymentProvider,
} from './payment-provider';

/** The SDK rejects with plain objects, which would be logged as "[object Object]". */
function toError(error: any): Error {
  if (error instanceof Error) return error;
  return new Error(error?.error?.description ?? `Razorpay request failed (${error?.statusCode ?? 'no response'})`);
}

/** Razorpay order, paid in Razorpay's own window (UPI, cards, net banking). */
@Injectable()
export class RazorpayProvider implements PaymentProvider {
  readonly gateway = PaymentGateway.RAZORPAY;
  readonly method = PaymentMethod.RAZORPAY_CARD;
  private readonly logger = new Logger(RazorpayProvider.name);
  private cachedClient?: any;

  constructor(private config: ConfigService) {}

  private get keyId(): string {
    return this.config.get<string>('payment.razorpayKeyId') ?? '';
  }

  private get keySecret(): string {
    return this.config.get<string>('payment.razorpayKeySecret') ?? '';
  }

  isConfigured(): boolean {
    return Boolean(this.keyId && this.keySecret);
  }

  private async call<T>(request: (client: any) => Promise<T>): Promise<T> {
    this.cachedClient ??= new Razorpay({ key_id: this.keyId, key_secret: this.keySecret });
    try {
      return await request(this.cachedClient);
    } catch (error) {
      throw toError(error);
    }
  }

  private action(payment: Payment, orderId: string): CheckoutAction {
    return {
      razorpay: {
        keyId: this.keyId,
        orderId,
        amount: toMinorUnits(payment.amount, payment.currency),
        currency: payment.currency,
      },
    };
  }

  async createCheckout({ payment }: CheckoutRequest): Promise<CreatedCheckout> {
    const order = await this.call<{ id: string }>((client) =>
      client.orders.create({
        amount: toMinorUnits(payment.amount, payment.currency),
        currency: payment.currency,
        receipt: payment.paymentReference,
        notes: { paymentId: payment.id },
      }),
    );
    return { externalId: order.id, action: this.action(payment, order.id) };
  }

  async getState(payment: Payment): Promise<GatewayState> {
    const orderId = payment.gatewayPaymentId!;
    const { items } = await this.call<{ items: any[] }>((client) => client.orders.fetchPayments(orderId));

    let charge = items.find((item) => item.status === 'captured');
    if (!charge) {
      // Accounts without automatic capture leave the money reserved, and
      // Razorpay hands it back to the customer unless we take it.
      const authorized = items.find((item) => item.status === 'authorized');
      if (authorized) {
        charge = await this.call((client) =>
          client.payments.capture(authorized.id, authorized.amount, authorized.currency),
        );
      }
    }
    if (charge) {
      return {
        status: 'paid',
        chargeId: charge.id,
        amount: fromMinorUnits(Number(charge.amount), charge.currency),
        currency: charge.currency.toUpperCase(),
      };
    }
    if (items.some((item) => item.status === 'refunded')) {
      return { status: 'closed', reason: 'The payment was refunded at Razorpay' };
    }
    return { status: 'open', action: this.action(payment, orderId) };
  }

  async refund(payment: Payment, chargeId: string): Promise<void> {
    try {
      await this.call((client) => client.payments.refund(chargeId, { notes: { paymentId: payment.id } }));
    } catch (error) {
      const charge = await this.call<{ status: string }>((client) => client.payments.fetch(chargeId)).catch(() => null);
      if (charge?.status === 'refunded') return;
      throw error;
    }
  }

  async readWebhook(rawBody: Buffer, headers: IncomingHttpHeaders): Promise<GatewayEvent | null> {
    const secret = this.config.get<string>('payment.razorpayWebhookSecret');
    if (!secret) {
      this.logger.error('RAZORPAY_WEBHOOK_SECRET is not set, so Razorpay webhooks are refused');
      return null;
    }
    const expected = Buffer.from(createHmac('sha256', secret).update(rawBody).digest('hex'));
    const received = Buffer.from(String(headers['x-razorpay-signature'] ?? ''));
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;

    const body = JSON.parse(rawBody.toString('utf8'));
    const charge = body.payload?.payment?.entity;
    return {
      // The same event is re-sent with the same id; the payment id would not do,
      // because "authorized" and "captured" are separate events for one payment.
      id: String(headers['x-razorpay-event-id'] ?? createHash('sha256').update(rawBody).digest('hex')),
      type: body.event ?? 'unknown',
      externalId: charge?.order_id ?? body.payload?.order?.entity?.id,
    };
  }
}
