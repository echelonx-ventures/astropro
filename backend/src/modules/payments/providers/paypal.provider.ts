import { IncomingHttpHeaders } from 'http';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Payment, PaymentGateway, PaymentMethod, Prisma } from '@prisma/client';
import { priceDecimals } from '../money';
import { CheckoutRequest, CreatedCheckout, GatewayEvent, GatewayState, PaymentProvider } from './payment-provider';

/** https://developer.paypal.com/api/rest/reference/currency-codes/ */
const TAKEN = new Set(
  'AUD BRL CAD CHF CNY CZK DKK EUR GBP HKD HUF ILS JPY MXN MYR NOK NZD PHP PLN SEK SGD THB TWD USD'.split(' '),
);

class PayPalError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly issue?: string,
  ) {
    super(message);
  }
}

/** PayPal Orders v2: the customer approves at PayPal, then we take the money. */
@Injectable()
export class PayPalProvider implements PaymentProvider {
  readonly gateway = PaymentGateway.PAYPAL;
  readonly method = PaymentMethod.PAYPAL;
  private readonly logger = new Logger(PayPalProvider.name);
  private token?: { value: string; expiresAt: number; account: string };

  constructor(private config: ConfigService) {}

  private setting(name: string): string {
    return this.config.get<string>(`payment.${name}`) ?? '';
  }

  isConfigured(): boolean {
    return Boolean(this.setting('paypalClientId') && this.setting('paypalClientSecret'));
  }

  supports(currency: string): boolean {
    return TAKEN.has(currency.toUpperCase());
  }

  private get baseUrl(): string {
    return this.setting('paypalMode') === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
  }

  private async accessToken(): Promise<string> {
    const account = [this.baseUrl, this.setting('paypalClientId'), this.setting('paypalClientSecret')].join();
    if (this.token?.account === account && this.token.expiresAt > Date.now()) return this.token.value;
    const credentials = Buffer.from(`${this.setting('paypalClientId')}:${this.setting('paypalClientSecret')}`);
    const response = await fetch(`${this.baseUrl}/v1/oauth2/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${credentials.toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new PayPalError(`PayPal refused our credentials (${response.status})`, response.status);
    const body = (await response.json()) as { access_token: string; expires_in: number };
    this.token = { value: body.access_token, expiresAt: Date.now() + (body.expires_in - 60) * 1000, account };
    return this.token.value;
  }

  /** requestId makes a repeated POST return the first result instead of acting twice. */
  private async request(method: 'GET' | 'POST', path: string, body?: string, requestId?: string): Promise<any> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${await this.accessToken()}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
        ...(requestId && { 'PayPal-Request-Id': requestId }),
      },
      body,
      signal: AbortSignal.timeout(15_000),
    });
    const data: any = await response.json().catch(() => null);
    if (!response.ok) {
      const issue = data?.details?.[0]?.issue;
      throw new PayPalError(`PayPal ${method} failed: ${issue ?? data?.name ?? response.status}`, response.status, issue);
    }
    return data;
  }

  private approvalUrl(order: any): string | undefined {
    return order.links?.find((link: any) => link.rel === 'payer-action' || link.rel === 'approve')?.href;
  }

  async createCheckout({ payment, description, successUrl, cancelUrl }: CheckoutRequest): Promise<CreatedCheckout> {
    const order = await this.request(
      'POST',
      '/v2/checkout/orders',
      JSON.stringify({
        intent: 'CAPTURE',
        purchase_units: [
          {
            reference_id: payment.paymentReference,
            custom_id: payment.id,
            description: description.slice(0, 127),
            amount: {
              currency_code: payment.currency,
              value: payment.amount.toFixed(priceDecimals(payment.currency)),
            },
          },
        ],
        payment_source: {
          paypal: {
            experience_context: {
              return_url: successUrl,
              cancel_url: cancelUrl,
              user_action: 'PAY_NOW',
              shipping_preference: 'NO_SHIPPING',
            },
          },
        },
      }),
      payment.id,
    );
    const redirectUrl = this.approvalUrl(order);
    if (!redirectUrl) throw new Error(`PayPal order ${order.id} has no approval link`);
    return { externalId: order.id, action: { redirectUrl } };
  }

  async getState(payment: Payment): Promise<GatewayState> {
    const path = `/v2/checkout/orders/${encodeURIComponent(payment.gatewayPaymentId!)}`;
    let order: any;
    try {
      order = await this.request('GET', path);
    } catch (error) {
      if ((error as PayPalError).status === 404) return { status: 'closed', reason: 'The PayPal checkout expired' };
      throw error;
    }

    if (order.status === 'APPROVED') {
      try {
        order = await this.request('POST', `${path}/capture`, '{}', `capture-${payment.id}`);
      } catch (error) {
        const issue = (error as PayPalError).issue;
        if (issue === 'INSTRUMENT_DECLINED') {
          return { status: 'open', action: { redirectUrl: this.approvalUrl(order) } };
        }
        if (issue !== 'ORDER_ALREADY_CAPTURED') throw error;
        order = await this.request('GET', path);
      }
    }

    const capture = order.purchase_units?.[0]?.payments?.captures?.[0];
    if (capture?.status === 'COMPLETED') {
      return {
        status: 'paid',
        chargeId: capture.id,
        amount: new Prisma.Decimal(capture.amount.value),
        currency: capture.amount.currency_code,
      };
    }
    if (capture?.status === 'PENDING') return { status: 'open' };
    if (capture) return { status: 'closed', reason: `PayPal reported the payment as ${capture.status.toLowerCase()}` };
    if (order.status === 'VOIDED') return { status: 'closed', reason: 'The PayPal checkout was cancelled' };

    const redirectUrl = this.approvalUrl(order);
    return { status: 'open', action: redirectUrl ? { redirectUrl } : undefined };
  }

  async refund(payment: Payment, chargeId: string): Promise<void> {
    try {
      const refund = await this.request('POST', `/v2/payments/captures/${encodeURIComponent(chargeId)}/refund`, '{}');
      if (refund.status === 'FAILED' || refund.status === 'CANCELLED') {
        throw new Error(`PayPal refund ${refund.id} for payment ${payment.id} is ${refund.status}`);
      }
    } catch (error) {
      if ((error as PayPalError).issue === 'CAPTURE_FULLY_REFUNDED') return;
      throw error;
    }
  }

  async readWebhook(rawBody: Buffer, headers: IncomingHttpHeaders): Promise<GatewayEvent | null> {
    const webhookId = this.setting('paypalWebhookId');
    if (!webhookId) {
      this.logger.error('PAYPAL_WEBHOOK_ID is not set, so PayPal webhooks are refused');
      return null;
    }
    if (!headers['paypal-transmission-sig']) return null;

    const signed = JSON.stringify({
      auth_algo: headers['paypal-auth-algo'],
      cert_url: headers['paypal-cert-url'],
      transmission_id: headers['paypal-transmission-id'],
      transmission_sig: headers['paypal-transmission-sig'],
      transmission_time: headers['paypal-transmission-time'],
      webhook_id: webhookId,
    });
    const raw = rawBody.toString('utf8');
    const event = JSON.parse(raw);
    // The event goes back byte for byte: re-encoding it would break the check.
    let result: any;
    try {
      result = await this.request(
        'POST',
        '/v1/notifications/verify-webhook-signature',
        `${signed.slice(0, -1)},"webhook_event":${raw}}`,
      );
    } catch (error) {
      if ((error as PayPalError).status === 400) return null;
      throw error;
    }
    if (result?.verification_status !== 'SUCCESS') return null;

    const resource = event.resource ?? {};
    return {
      id: event.id,
      type: event.event_type ?? 'unknown',
      externalId:
        event.resource_type === 'checkout-order' ? resource.id : resource.supplementary_data?.related_ids?.order_id,
      paymentId: resource.custom_id ?? resource.purchase_units?.[0]?.custom_id,
    };
  }
}
