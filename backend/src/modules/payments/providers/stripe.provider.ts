import { IncomingHttpHeaders } from 'http';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Payment, PaymentGateway, PaymentMethod } from '@prisma/client';
import Stripe from 'stripe';
import { fromMinorUnits, toMinorUnits } from '../money';
import { CheckoutRequest, CreatedCheckout, GatewayEvent, GatewayState, PaymentProvider } from './payment-provider';

/** Stripe's minimum is 30 minutes; the extra minute allows for clock differences. */
const SESSION_LIFETIME_SECONDS = 31 * 60;

/** Stripe Checkout: the customer pays on a page hosted by Stripe. */
@Injectable()
export class StripeProvider implements PaymentProvider {
  readonly gateway = PaymentGateway.STRIPE;
  readonly method = PaymentMethod.STRIPE_CARD;
  private readonly logger = new Logger(StripeProvider.name);
  private cached?: { key: string; client: Stripe };

  constructor(private config: ConfigService) {}

  isConfigured(): boolean {
    return Boolean(this.config.get<string>('payment.stripeSecretKey'));
  }

  private get client(): Stripe {
    const key = this.config.get<string>('payment.stripeSecretKey')!;
    if (this.cached?.key !== key) {
      this.cached = { key, client: new Stripe(key, { timeout: 15_000, maxNetworkRetries: 2 }) };
    }
    return this.cached!.client;
  }

  async createCheckout({ payment, description, customerEmail, successUrl, cancelUrl }: CheckoutRequest): Promise<CreatedCheckout> {
    const metadata = { paymentId: payment.id };
    const session = await this.client.checkout.sessions.create(
      {
        mode: 'payment',
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: payment.currency.toLowerCase(),
              unit_amount: toMinorUnits(payment.amount, payment.currency),
              product_data: { name: description },
            },
          },
        ],
        client_reference_id: payment.id,
        customer_email: customerEmail,
        metadata,
        payment_intent_data: { metadata },
        expires_at: Math.floor(Date.now() / 1000) + SESSION_LIFETIME_SECONDS,
        success_url: successUrl,
        cancel_url: cancelUrl,
      },
      { idempotencyKey: `checkout-${payment.id}` },
    );
    return { externalId: session.id, action: { redirectUrl: session.url! } };
  }

  async getState(payment: Payment): Promise<GatewayState> {
    const session = await this.client.checkout.sessions.retrieve(payment.gatewayPaymentId!);
    if (session.payment_status === 'paid') {
      const intent = session.payment_intent;
      return {
        status: 'paid',
        chargeId: typeof intent === 'string' ? intent : intent!.id,
        amount: fromMinorUnits(session.amount_total!, session.currency!),
        currency: session.currency!.toUpperCase(),
      };
    }
    if (session.status === 'expired') return { status: 'closed', reason: 'The checkout expired before it was paid' };
    if (session.status === 'open' && session.url) return { status: 'open', action: { redirectUrl: session.url } };
    return { status: 'open' };
  }

  async refund(payment: Payment, chargeId: string): Promise<void> {
    try {
      const refund = await this.client.refunds.create({
        payment_intent: chargeId,
        metadata: { paymentId: payment.id },
      });
      if (refund.status === 'failed' || refund.status === 'canceled') {
        throw new Error(`Stripe refund ${refund.id} is ${refund.status}`);
      }
    } catch (error) {
      if ((error as Stripe.errors.StripeError).code === 'charge_already_refunded') return;
      throw error;
    }
  }

  async readWebhook(rawBody: Buffer, headers: IncomingHttpHeaders): Promise<GatewayEvent | null> {
    const secret = this.config.get<string>('payment.stripeWebhookSecret');
    if (!secret) {
      this.logger.error('STRIPE_WEBHOOK_SECRET is not set, so Stripe webhooks are refused');
      return null;
    }
    let event: Stripe.Event;
    try {
      event = this.client.webhooks.constructEvent(rawBody, headers['stripe-signature'] ?? '', secret);
    } catch {
      return null;
    }
    const object = event.data.object as { id?: string; object?: string; metadata?: Record<string, string> };
    return {
      id: event.id,
      type: event.type,
      externalId: object.object === 'checkout.session' ? object.id : undefined,
      paymentId: object.metadata?.paymentId,
    };
  }
}
