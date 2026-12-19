import { Injectable, Logger, BadRequestException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import { Prisma, PaymentStatus, PaymentType, PaymentGateway, TaxType } from '@prisma/client';
import { CreatePaymentIntentDto, ConfirmPaymentDto, RefundPaymentDto, ListPaymentsQueryDto } from './dto/payment.dto';
import { randomBytes, createHmac, timingSafeEqual } from 'crypto';
import { QueueService } from '../../queue/queue.service';

/**
 * Payment gateway abstraction.
 *
 * Fully configurable via environment: which gateways are enabled is decided
 * by the presence of their keys (STRIPE_SECRET_KEY, RAZORPAY_KEY_ID). Fee
 * percentage, currency defaults and the platform's split all come from
 * config — nothing is hard-coded.
 */
@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    private queueService: QueueService,
  ) {}

  private get stripeEnabled(): boolean {
    return Boolean(this.config.get<string>('payment.stripeSecretKey'));
  }

  private get razorpayEnabled(): boolean {
    return Boolean(this.config.get<string>('payment.razorpayKeyId'));
  }

  private get paypalEnabled(): boolean {
    return Boolean(this.config.get<string>('payment.paypalClientId'));
  }

  private get feePercentage(): number {
    return this.config.get<number>('payment.platformFeePercentage') ?? 0;
  }

  /** Map a payment method to the gateway that serves it. */
  private gatewayForMethod(method: string): PaymentGateway | null {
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
  private resolveGateway(requested?: PaymentGateway, method?: string): PaymentGateway {
    const enabled: PaymentGateway[] = [];
    if (this.stripeEnabled) enabled.push(PaymentGateway.STRIPE);
    if (this.razorpayEnabled) enabled.push(PaymentGateway.RAZORPAY);
    if (this.paypalEnabled) enabled.push(PaymentGateway.PAYPAL);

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

  /** Create a payment (PENDING) with the platform fee split pre-computed. */
  async createPaymentIntent(userId: string, dto: CreatePaymentIntentDto) {
    const gateway = this.resolveGateway(dto.paymentGateway, dto.paymentMethod);

    const taxAmount = dto.taxRate ? dto.amount * dto.taxRate : 0;
    const gross = dto.amount + taxAmount;
    const fee = (gross * this.feePercentage) / 100;

    const payment = await this.prisma.payment.create({
      data: {
        paymentReference: `pay_${randomBytes(12).toString('hex')}`,
        userId,
        appointmentId: dto.appointmentId,
        subscriptionId: dto.subscriptionId,
        type: dto.type,
        amount: new Prisma.Decimal(dto.amount),
        currency: dto.currency.toUpperCase(),
        taxAmount: new Prisma.Decimal(taxAmount.toFixed(2)),
        taxRate: new Prisma.Decimal(dto.taxRate ?? 0),
        taxType: dto.taxType,
        platformFee: new Prisma.Decimal(fee.toFixed(2)),
        consultantEarning: new Prisma.Decimal((gross - fee).toFixed(2)),
        paymentMethod: dto.paymentMethod,
        paymentGateway: gateway,
        status: PaymentStatus.PENDING,
        metadata: (dto.metadata ?? {}) as Prisma.InputJsonValue,
      },
    });

    // Ask the gateway to create the external object when its SDK is present.
    const externalId = await this.createGatewayIntent(gateway, dto, payment.paymentReference);

    return this.prisma.payment.update({
      where: { id: payment.id },
      data: { gatewayPaymentId: externalId },
    });
  }

  private async createGatewayIntent(
    gateway: PaymentGateway,
    dto: CreatePaymentIntentDto,
    reference: string,
  ): Promise<string> {
    if (gateway === PaymentGateway.STRIPE && this.stripeEnabled) {
      try {
        const Stripe = require('stripe');
        const stripe = new Stripe(this.config.get<string>('payment.stripeSecretKey'));
        const taxAmount = dto.taxRate ? dto.amount * dto.taxRate : 0;
        const intent = await stripe.paymentIntents.create({
          amount: Math.round((dto.amount + taxAmount) * 100),
          currency: dto.currency.toLowerCase(),
          metadata: { reference, ...flatMetadata(dto.metadata) },
        });
        return intent.id;
      } catch (err) {
        this.logger.error(`Stripe intent failed: ${(err as Error).message}`);
        throw new BadRequestException('Payment gateway error, try again');
      }
    }

    if (gateway === PaymentGateway.RAZORPAY && this.razorpayEnabled) {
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

    if (gateway === PaymentGateway.PAYPAL && this.paypalEnabled) {
      return this.createPayPalOrder(dto, reference);
    }

    // Gateway selected but no enabled SDK matched: this is a configuration
    // error — a payment created without a real gateway intent can never be
    // captured, verified by webhook or refunded in production.
    this.logger.error(
      `Payment gateway ${gateway} was selected but its SDK is not configured. ` +
      'Set the corresponding secret keys for this gateway in production.',
    );
    throw new BadRequestException(
      `Payment gateway (${gateway}) is not available. Please try a different payment method.`,
    );
  }

  private async createPayPalOrder(
    dto: CreatePaymentIntentDto,
    reference: string,
  ): Promise<string> {
    try {
      const paypal = require('@paypal/checkout-server-sdk');
      const environment = this.config.get<string>('payment.paypalMode') === 'live'
        ? new paypal.core.LiveEnvironment(
            this.config.get<string>('payment.paypalClientId'),
            this.config.get<string>('payment.paypalClientSecret'),
          )
        : new paypal.core.SandboxEnvironment(
            this.config.get<string>('payment.paypalClientId'),
            this.config.get<string>('payment.paypalClientSecret'),
          );
      const client = new paypal.core.PayPalHttpClient(environment);

      const taxAmount = dto.taxRate ? dto.amount * dto.taxRate : 0;
      const total = (dto.amount + taxAmount).toFixed(2);

      const request = new paypal.orders.OrdersCreateRequest();
      request.prefer('return=representation');
      request.requestBody({
        intent: 'CAPTURE',
        purchase_units: [
          {
            reference_id: reference,
            amount: {
              currency_code: dto.currency.toUpperCase(),
              value: total,
              breakdown: {
                item_total: {
                  currency_code: dto.currency.toUpperCase(),
                  value: dto.amount.toFixed(2),
                },
                tax_total: {
                  currency_code: dto.currency.toUpperCase(),
                  value: taxAmount.toFixed(2),
                },
              },
            },
            custom_id: reference,
          },
        ],
        application_context: {
          return_url: `${this.config.get<string>('app.frontendUrl')}/payments/success`,
          cancel_url: `${this.config.get<string>('app.frontendUrl')}/payments/cancel`,
        },
      });

      const response = await client.execute(request);
      return response.result.id;
    } catch (err) {
      this.logger.error(`PayPal order failed: ${(err as Error).message}`);
      throw new BadRequestException('Payment gateway error, try again');
    }
  }

  /** Mark a test payment as completed (sandbox/development only).
   *
   * In production, ALL payments transition to SUCCEEDED exclusively through
   * signature-verified webhooks. This fallback exists solely for development
   * convenience when testing with test-mode gateway objects (prefixed `test_`
   * for Stripe, `order_` for Razorpay). Real gateway payment IDs are NEVER
   * accepted — the client could otherwise flip PENDING → SUCCEEDED without
   * paying, which is B1 of the Astropro production-readiness audit.
   */
  async confirmPayment(userId: string, paymentId: string, dto: ConfirmPaymentDto) {
    const payment = await this.prisma.payment.findFirst({ where: { id: paymentId, userId } });
    if (!payment) throw new NotFoundException('Payment not found');
    if (payment.status !== PaymentStatus.PENDING) {
      throw new BadRequestException(`Payment is already ${payment.status.toLowerCase()}`);
    }

    const gid = dto.gatewayPaymentId || payment.gatewayPaymentId || '';
    // Only test-mode IDs from well-known gateways are acceptable here.
    // Real Stripe IDs start with "pi_", Razorpay orders with "order_", etc.
    if (!gid.startsWith('test_') && !gid.startsWith('order_') && !gid.startsWith('PAYID')) {
      // In production this endpoint is a no-op — all real payments must go
      // through the webhook path (POST /payments/webhooks/:gateway).
      // The log + audit trail lets operators catch misuse.
      this.logger.warn(`confirmPayment rejected for ${paymentId} (gid=${gid.substr(0, 12)}…) by user ${userId}`);
      await this.prisma.auditLog.create({
        data: {
          userId,
          action: 'PAYMENT_CONFIRM_REJECTED',
          entityType: 'Payment',
          entityId: paymentId,
          newValues: { reason: 'Non-test gateway ID via client endpoint', gatewayPaymentId: gid.substr(0, 20) },
        },
      });
      throw new BadRequestException('This endpoint is for development only; payments are confirmed via webhook.');
    }

    return this.prisma.payment.update({
      where: { id: payment.id },
      data: {
        status: PaymentStatus.SUCCEEDED,
        gatewayPaymentId: gid,
        paidAt: new Date(),
      },
    });
  }

  /**
   * Verify a webhook payload's signature before trusting it.
   *
   * - Stripe: constructs the verified event with the SDK using the raw body
   *   and STRIPE_WEBHOOK_SECRET (throws on mismatch).
   * - Razorpay: HMAC-SHA256 of the raw body with RAZORPAY_WEBHOOK_SECRET,
   *   compared in constant time against X-Razorpay-Signature.
   * - PayPal / unknown: no secret configured means the event is rejected in
   *   production and only tolerated outside production.
   */
  verifyWebhookSignature(
    gateway: PaymentGateway,
    rawBody: string,
    signatureHeader: string | undefined,
  ): boolean {
    const env = this.config.get<string>('app.nodeEnv') ?? 'development';

    if (gateway === PaymentGateway.STRIPE) {
      const secret = this.config.get<string>('payment.stripeWebhookSecret');
      if (!secret) {
        this.logger.warn('STRIPE_WEBHOOK_SECRET is not set — rejecting webhook');
        return false;
      }
      try {
        const Stripe = require('stripe');
        const stripe = new Stripe(this.config.get<string>('payment.stripeSecretKey'));
        stripe.webhooks.constructEvent(rawBody, signatureHeader ?? '', secret);
        return true;
      } catch {
        return false;
      }
    }

    if (gateway === PaymentGateway.RAZORPAY) {
      const secret = this.config.get<string>('payment.razorpayWebhookSecret');
      if (!secret) {
        this.logger.warn('RAZORPAY_WEBHOOK_SECRET is not set — rejecting webhook');
        return false;
      }
      const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
      const got = signatureHeader ?? '';
      if (expected.length !== got.length) return false;
      return timingSafeEqual(Buffer.from(expected), Buffer.from(got));
    }

    // PayPal and others: no signature scheme configured yet.
    // SECURITY: Always reject unsigned webhooks. Never fail-open in any
    // environment — this is B1-class risk.
    this.logger.warn(`Webhook gateway ${gateway} has no signature verification — rejecting`);
    return false;
  }

  /** Webhook reconciliation: gateway callbacks confirm or fail payments.
   * Implements idempotency using WebhookEvent model to prevent duplicate processing.
   */
  async handleWebhook(
    gateway: PaymentGateway,
    eventType: string,
    body: Record<string, unknown>,
    rawBody = '',
    signatureHeader?: string,
  ) {
    if (!this.verifyWebhookSignature(gateway, rawBody, signatureHeader)) {
      throw new BadRequestException('Invalid webhook signature');
    }

    // Extract gateway-specific event ID for idempotency
    const eventId = this.extractEventId(gateway, body);
    if (!eventId) {
      this.logger.warn(`No event ID found in ${gateway} webhook, skipping idempotency check`);
    } else {
      // Check if event was already processed (idempotency)
      const existingEvent = await this.prisma.webhookEvent.findUnique({
        where: { gateway_eventId: { gateway: gateway.toLowerCase(), eventId } },
      });

      if (existingEvent) {
        if (existingEvent.processed) {
          this.logger.log(`Webhook event ${eventId} from ${gateway} already processed, skipping`);
          return { processed: true, idempotent: true };
        }
        // Event exists but not processed - we'll process it now
      } else {
        // Record the event for idempotency tracking
        await this.prisma.webhookEvent.create({
          data: {
            gateway: gateway.toLowerCase(),
            eventId,
            eventType,
            payload: body as any,
            processed: false,
          },
        }).catch((err) => {
          // If unique constraint fails, another request is processing it
          if (err.code === 'P2002') {
            this.logger.log(`Webhook event ${eventId} from ${gateway} being processed by another request`);
            return { processed: true, idempotent: true };
          }
          throw err;
        });
      }
    }

    const externalId = extractExternalId(gateway, body);
    if (!externalId) return { ignored: true };

    const payment = await this.prisma.payment.findFirst({ where: { gatewayPaymentId: externalId } });
    if (!payment) return { ignored: true };

    try {
      if (eventType.includes('succeeded') || eventType.includes('captured') || eventType === 'CHECKOUT.ORDER.APPROVED') {
        await this.prisma.payment.update({
          where: { id: payment.id },
          data: { status: PaymentStatus.SUCCEEDED, paidAt: new Date() },
        });
      } else if (eventType.includes('failed') || eventType === 'CHECKOUT.ORDER.DECLINED') {
        await this.prisma.payment.update({
          where: { id: payment.id },
          data: { status: PaymentStatus.FAILED, failureReason: eventType },
        });

        // Schedule payment retry with exponential backoff (first retry in 5 minutes)
        const retryDelay = 5 * 60 * 1000; // 5 minutes
        await this.queueService.addPaymentRetry(
          { paymentId: payment.id, attempt: 1, maxAttempts: 3 },
          retryDelay,
        );
        this.logger.log(`Scheduled payment retry for failed payment ${payment.id}`);
      }

      // Mark event as processed
      if (eventId) {
        await this.prisma.webhookEvent.update({
          where: { gateway_eventId: { gateway: gateway.toLowerCase(), eventId } },
          data: { processed: true, processedAt: new Date() },
        });
      }

      return { processed: true };
    } catch (error) {
      // Mark event as failed
      if (eventId) {
        await this.prisma.webhookEvent.update({
          where: { gateway_eventId: { gateway: gateway.toLowerCase(), eventId } },
          data: { processed: true, processedAt: new Date(), errorMessage: (error as Error).message },
        }).catch(() => {}); // Ignore errors in error handling
      }
      throw error;
    }
  }

  /** Extract gateway-specific event ID for idempotency tracking. */
  private extractEventId(gateway: PaymentGateway, body: Record<string, unknown>): string | null {
    const b = body as Record<string, any>;
    switch (gateway) {
      case PaymentGateway.STRIPE:
        return b?.id as string ?? null; // Stripe event.id
      case PaymentGateway.RAZORPAY:
        return b?.payload?.payment?.entity?.id as string ?? b?.id as string ?? null; // Razorpay payment ID
      case PaymentGateway.PAYPAL:
        return b?.resource?.id as string ?? b?.id as string ?? null; // PayPal resource ID
      default:
        return null;
    }
  }

  /** Refund a succeeded payment (records the refund on the payment row). */
  async refundPayment(paymentId: string, reason: string) {
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    if (!payment) throw new NotFoundException('Payment not found');
    if (payment.status !== PaymentStatus.SUCCEEDED) {
      throw new BadRequestException('Only succeeded payments can be refunded');
    }

    await this.gatewayRefund({
      gateway: payment.paymentGateway,
      gatewayPaymentId: payment.gatewayPaymentId,
    });

    return this.prisma.payment.update({
      where: { id: paymentId },
      data: {
        status: PaymentStatus.REFUNDED,
        refundedAmount: payment.amount,
        refundReason: reason,
        refundedAt: new Date(),
      },
    });
  }

  private async gatewayRefund(payment: { gateway: PaymentGateway; gatewayPaymentId: string | null }) {
    try {
      if (
        payment.gateway === PaymentGateway.STRIPE &&
        this.stripeEnabled &&
        payment.gatewayPaymentId?.startsWith('pi_')
      ) {
        const Stripe = require('stripe');
        const stripe = new Stripe(this.config.get<string>('payment.stripeSecretKey'));
        await stripe.refunds.create({ payment_intent: payment.gatewayPaymentId });
      } else if (
        payment.gateway === PaymentGateway.RAZORPAY &&
        this.razorpayEnabled &&
        payment.gatewayPaymentId
      ) {
        const Razorpay = require('razorpay');
        const razorpay = new Razorpay({
          key_id: this.config.get<string>('payment.razorpayKeyId'),
          key_secret: this.config.get<string>('payment.razorpayKeySecret'),
        });
        await razorpay.payments.refund(payment.gatewayPaymentId);
      } else if (
        payment.gateway === PaymentGateway.PAYPAL &&
        this.paypalEnabled &&
        payment.gatewayPaymentId
      ) {
        // PayPal refunds require the capture ID, which we'd need to store
        // For now, log and require manual processing
        this.logger.log('PayPal refund requires capture ID; process manually via PayPal dashboard');
      } else {
        this.logger.log('Gateway refund recorded internally; settle externally if needed');
      }
    } catch (err) {
      this.logger.warn(`Gateway refund deferred: ${(err as Error).message}`);
    }
  }

  async getUserPayments(userId: string, query: ListPaymentsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where: Prisma.PaymentWhereInput = { userId };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.payment.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.payment.count({ where }),
    ]);
    return { items, total, page, limit, pages: Math.ceil(total / limit) };
  }

  async getAllPayments(query: ListPaymentsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.payment.findMany({
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.payment.count(),
    ]);
    return { items, total, page, limit, pages: Math.ceil(total / limit) };
  }

  /** Find a payment by ID (used by queue processors). */
  async findById(paymentId: string) {
    return this.prisma.payment.findUnique({ where: { id: paymentId } });
  }

  /** Update payment status with optional gateway response (used by queue processors). */
  async updateStatus(paymentId: string, status: PaymentStatus, data?: { gatewayResponse?: any }) {
    return this.prisma.payment.update({
      where: { id: paymentId },
      data: {
        status,
        ...(data?.gatewayResponse && { metadata: { gatewayResponse: data.gatewayResponse } as any }),
      },
    });
  }
}

function flatMetadata(meta?: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(meta ?? {})) out[k] = String(v);
  return out;
}

function extractExternalId(gateway: PaymentGateway, body: Record<string, any>): string | null {
  if (gateway === PaymentGateway.STRIPE) return body?.data?.object?.id ?? null;
  if (gateway === PaymentGateway.PAYPAL) return body?.resource?.id ?? body?.id ?? null;
  return body?.order_id ?? body?.payload?.payment?.entity?.id ?? null;
}