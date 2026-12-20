import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentGateway } from '@prisma/client';
import { CreatePaymentIntentDto } from '../dto/payment.dto';

/**
 * A permissive (MIT) lightweight abstraction that maps each PaymentGateway
 * to the inline SDK call.  Tests supply their own mock through DI by
 * overriding the provider.
 *
 * Extracted so the registry can be tested in isolation and replaced
 * wholesale when a full provider pattern is needed.
 */
@Injectable()
export class PaymentProviderRegistryService {
  private readonly logger = new Logger(PaymentProviderRegistryService.name);

  constructor(private config: ConfigService) {}

  private get stripeEnabled(): boolean {
    return Boolean(this.config.get<string>('payment.stripeSecretKey'));
  }
  private get razorpayEnabled(): boolean {
    return Boolean(this.config.get<string>('payment.razorpayKeyId'));
  }
  private get paypalEnabled(): boolean {
    return Boolean(this.config.get<string>('payment.paypalClientId'));
  }

  /** Return the list of gateways whose env keys are present. */
  getEnabledGateways(): PaymentGateway[] {
    const list: PaymentGateway[] = [];
    if (this.stripeEnabled) list.push(PaymentGateway.STRIPE);
    if (this.razorpayEnabled) list.push(PaymentGateway.RAZORPAY);
    if (this.paypalEnabled) list.push(PaymentGateway.PAYPAL);
    return list;
  }

  /** Map a payment method to the gateway that serves it. */
  gatewayForMethod(method: string): PaymentGateway | null {
    switch (method) {
      case 'STRIPE_CARD':
      case 'STRIPE_BANK':
        return PaymentGateway.STRIPE;
      case 'RAZORPAY_UPI':
      case 'RAZORPAY_CARD':
        return PaymentGateway.RAZORPAY;
      case 'PAYPAL':
        return PaymentGateway.PAYPAL;
      default:
        return null;
    }
  }

  /** Pick an enabled gateway; explicit request wins, else the first enabled one. */
  resolveGateway(requested?: PaymentGateway, method?: string): PaymentGateway {
    const enabled = this.getEnabledGateways();

    if (enabled.length === 0) {
      throw new BadRequestException('No payment gateways are configured on this server');
    }

    const preferred =
      requested ??
      (method ? this.gatewayForMethod(method) ?? undefined : undefined) ??
      enabled[0];

    if (!enabled.includes(preferred)) {
      throw new BadRequestException(`Gateway ${preferred} is not configured on this server`);
    }
    return preferred;
  }

  /**
   * Create an intent / order on the external gateway and return its
   * external id.  Throws BadRequestException on any SDK failure.
   */
  async createGatewayIntent(
    gateway: PaymentGateway,
    dto: CreatePaymentIntentDto,
    reference: string,
  ): Promise<string> {
    if (gateway === PaymentGateway.STRIPE && this.stripeEnabled) {
      return this.createStripeIntent(dto);
    }
    if (gateway === PaymentGateway.RAZORPAY && this.razorpayEnabled) {
      return this.createRazorpayOrder(dto, reference);
    }
    if (gateway === PaymentGateway.PAYPAL && this.paypalEnabled) {
      return this.createPayPalOrder(dto, reference);
    }

    this.logger.error(
      `Payment gateway ${gateway} was selected but its SDK is not configured. ` +
        'Set the corresponding secret keys for this gateway in production.',
    );
    throw new BadRequestException(
      `Payment gateway (${gateway}) is not available. Please try a different payment method.`,
    );
  }

  private async createStripeIntent(dto: CreatePaymentIntentDto): Promise<string> {
    try {
      const Stripe = require('stripe');
      const stripeInstance = new Stripe(this.config.get<string>('payment.stripeSecretKey'));
      const taxAmount = dto.taxRate ? dto.amount * dto.taxRate : 0;
      const intent = await stripeInstance.paymentIntents.create({
        amount: Math.round((dto.amount + taxAmount) * 100),
        currency: dto.currency.toLowerCase(),
        metadata: { reference: dto.appointmentId ?? '' },
      });
      return intent.id;
    } catch (err) {
      this.logger.error(`Stripe intent failed: ${(err as Error).message}`);
      throw new BadRequestException('Payment gateway error, try again');
    }
  }

  private async createRazorpayOrder(dto: CreatePaymentIntentDto, reference: string): Promise<string> {
    try {
      const Razorpay = require('razorpay');
      const razorpay = new Razorpay({
        key_id: this.config.get<string>('payment.razorpayKeyId'),
        key_secret: this.config.get<string>('payment.razorpayKeySecret'),
      });
      const taxAmount = dto.taxRate ? dto.amount * dto.taxRate : 0;
      const order = await razorpay.orders.create({
        amount: Math.round((dto.amount + taxAmount) * 100),
        currency: dto.currency.toUpperCase(),
        receipt: reference,
      });
      return order.id;
    } catch (err) {
      this.logger.error(`Razorpay order failed: ${(err as Error).message}`);
      throw new BadRequestException('Payment gateway error, try again');
    }
  }

  private async createPayPalOrder(dto: CreatePaymentIntentDto, reference: string): Promise<string> {
    try {
      const paypal = require('@paypal/checkout-server-sdk');
      const environment =
        this.config.get<string>('payment.paypalMode') === 'live'
          ? new paypal.core.LiveEnvironment(
              this.config.get<string>('payment.paypalClientId'),
              this.config.get<string>('payment.paypalClientSecret'),
            )
          : new paypal.core.SandboxEnvironment(
              this.config.get<string>('payment.paypalClientId'),
              this.config.get<string>('payment.paypalClientSecret'),
            );
      const client = new paypal.core.PayPalHttpClient(environment);
      const request = new paypal.orders.OrdersCreateRequest();
      request.prefer('return=representation');
      request.requestBody({
        intent: 'CAPTURE',
        purchase_units: [
          {
            reference_id: reference,
            amount: {
              currency_code: dto.currency.toUpperCase(),
              value: (dto.amount + (dto.taxRate ? dto.amount * dto.taxRate : 0)).toFixed(2),
            },
          },
        ],
      });
      const order = await client.execute(request);
      return order.result.id;
    } catch (err) {
      this.logger.error(`PayPal order failed: ${(err as Error).message}`);
      throw new BadRequestException('Payment gateway error, try again');
    }
  }
}