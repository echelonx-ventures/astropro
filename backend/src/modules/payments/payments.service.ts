import { siteUrl } from '../../database/site-url';
import { currentTenantId, MAIN_TENANT_ID } from '../../database/tenant-scope';
import { TenantSites } from '../../database/tenant-sites.service';
import { randomBytes } from 'crypto';
import { IncomingHttpHeaders } from 'http';
import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppointmentStatus, Payment, PaymentGateway, PaymentStatus, PaymentType, Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { NotificationJob, PaymentRetryJob, QueueService } from '../../queue/queue.service';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';
import { CreateCheckoutDto, ListPaymentsQueryDto } from './dto/payment.dto';
import { roundPrice } from './money';
import { CheckoutAction, GatewayState } from './providers/payment-provider';
import { PaymentProviderRegistryService } from './providers/payment-provider-registry.service';

const PAYABLE: AppointmentStatus[] = ['PENDING', 'CONFIRMED', 'RESCHEDULED'];
/** FAILED is included because a customer can still finish a checkout we had given up on. */
const UNSETTLED: PaymentStatus[] = ['PENDING', 'PROCESSING', 'FAILED'];

const MINUTE = 60_000;
/** When to ask the gateway again in case its webhook never arrives. */
const CHECKOUT_RECHECKS = [35 * MINUTE, 2 * 60 * MINUTE, 6 * 60 * MINUTE, 24 * 60 * MINUTE];
const REFUND_RETRIES = [5, 15, 60, 180, 720, 1440].map((minutes) => minutes * MINUTE);

export type RefundOutcome = 'REFUNDED' | 'PROCESSING' | 'NONE';

/**
 * Payments for appointments.
 *
 * - The price comes from the appointment, never from the request.
 * - A payment becomes SUCCEEDED only when the gateway itself says the money was
 *   taken (reconcile). The return page, webhooks and the background recheck are
 *   just three occasions to ask.
 * - A SUCCEEDED payment with a refundReason but no refundedAt is owed back to
 *   the customer and is retried until the gateway accepts the refund.
 */
@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private prisma: PrismaService,
    private config: ConfigService,
    private queueService: QueueService,
    private platformSettings: PlatformSettingsService,
    private registry: PaymentProviderRegistryService,
    private sites: TenantSites,
  ) {}

  getEnabledGateways(currency?: string): PaymentGateway[] {
    return this.registry.getEnabledGateways(currency);
  }

  // ---------------------------------------------------------------------
  // Paying
  // ---------------------------------------------------------------------

  /** Until when a booking made at this time can be paid. */
  async paymentDeadline(bookedAt: Date): Promise<Date> {
    const minutes = await this.platformSettings.getNumber('appointment.payment_hold_minutes', 30);
    return new Date(bookedAt.getTime() + minutes * MINUTE);
  }

  async createCheckout(userId: string, { appointmentId, gateway }: CreateCheckoutDto) {
    const provider = this.registry.get(gateway);

    const appointment = await this.prisma.appointment.findFirst({
      where: { id: appointmentId, userId },
      include: {
        user: { select: { email: true } },
        consultant: { select: { user: { select: { firstName: true, lastName: true } } } },
      },
    });
    if (!appointment) throw new NotFoundException('Appointment not found');
    if (!PAYABLE.includes(appointment.status)) {
      throw new BadRequestException(`This appointment can no longer be paid for (${appointment.status.toLowerCase()})`);
    }
    if (appointment.scheduledAt <= new Date()) throw new BadRequestException('This appointment has already started');

    const amount = roundPrice(appointment.amountCharged, appointment.currency);
    if (!amount.isPositive() || amount.isZero()) throw new BadRequestException('This appointment is free of charge');

    if (provider.supports?.(appointment.currency) === false) {
      throw new BadRequestException(`${gateway} does not take ${appointment.currency}. Please choose another way to pay.`);
    }

    const reusable = await this.findOpenCheckout(appointmentId, gateway, amount);
    if (reusable) return reusable;
    if ((await this.paymentDeadline(appointment.createdAt)) <= new Date()) {
      throw new BadRequestException('The time to pay for this booking has run out. Please book again.');
    }

    const fee = roundPrice(amount.times(await this.resolveFeePercentage()).div(100), appointment.currency);
    const payment = await this.prisma.payment.create({
      data: {
        paymentReference: `pay_${randomBytes(12).toString('hex')}`,
        userId,
        appointmentId,
        type: PaymentType.APPOINTMENT,
        amount,
        currency: appointment.currency.toUpperCase(),
        platformFee: fee,
        consultantEarning: amount.minus(fee),
        paymentMethod: provider.method,
        paymentGateway: gateway,
        status: PaymentStatus.PENDING,
      },
    });

    const site = siteUrl(this.config);
    const returnUrl = `${site}/appointments/${appointmentId}?payment=${payment.id}`;
    const consultant = appointment.consultant.user;
    try {
      const { externalId, action } = await provider.createCheckout({
        payment,
        description: `Consultation with ${consultant.firstName} ${consultant.lastName}`,
        customerEmail: appointment.user.email,
        successUrl: returnUrl,
        cancelUrl: `${returnUrl}&cancelled=1`,
      });
      await this.prisma.payment.update({ where: { id: payment.id }, data: { gatewayPaymentId: externalId } });
      await this.scheduleRecheck({ kind: 'checkout', paymentId: payment.id, attempt: 1 });
      return { paymentId: payment.id, gateway, ...action };
    } catch (error) {
      this.logger.error(`${gateway} checkout for payment ${payment.id} failed: ${(error as Error).message}`);
      await this.prisma.payment.update({
        where: { id: payment.id },
        data: { status: PaymentStatus.FAILED, failureReason: 'The checkout could not be started' },
      });
      throw new BadGatewayException('The payment provider did not respond. Please try again or use another method.');
    }
  }

  /** Continues an unfinished checkout, and refuses a second one once money was taken. */
  private async findOpenCheckout(
    appointmentId: string,
    gateway: PaymentGateway,
    amount: Prisma.Decimal,
  ): Promise<({ paymentId: string; gateway: PaymentGateway } & CheckoutAction) | null> {
    const earlier = await this.prisma.payment.findMany({
      where: { appointmentId, status: { in: [PaymentStatus.SUCCEEDED, PaymentStatus.PENDING] } },
      orderBy: { createdAt: 'desc' },
    });

    let open: ({ paymentId: string; gateway: PaymentGateway } & CheckoutAction) | null = null;
    for (const payment of earlier) {
      let state: GatewayState | undefined;
      let current = payment;
      if (payment.status === PaymentStatus.PENDING) {
        if (!payment.gatewayPaymentId) continue;
        try {
          ({ payment: current, state } = await this.reconcile(payment));
        } catch (error) {
          // The other gateway may be down. Should that payment go through after
          // all, settle() refunds whichever one arrives second.
          this.logger.warn(`Could not check earlier payment ${payment.id}: ${(error as Error).message}`);
          continue;
        }
      }
      if (current.status === PaymentStatus.SUCCEEDED && !current.refundReason) {
        throw new ConflictException('This appointment is already paid');
      }
      if (state?.status !== 'open') continue;
      if (!state.action) {
        throw new ConflictException('Your payment is still being processed. Please check again in a few minutes.');
      }
      if (!open && payment.paymentGateway === gateway && payment.amount.equals(amount)) {
        open = { paymentId: payment.id, gateway, ...state.action };
      }
    }
    return open;
  }

  /** The customer is back from the gateway: find out what happened. */
  async confirmPayment(userId: string, paymentId: string) {
    const payment = await this.prisma.payment.findFirst({ where: { id: paymentId, userId } });
    if (!payment) throw new NotFoundException('Payment not found');

    let current: Payment;
    try {
      ({ payment: current } = await this.reconcile(payment));
    } catch (error) {
      this.logger.error(`Could not check payment ${paymentId}: ${(error as Error).message}`);
      throw new ServiceUnavailableException('We could not check your payment yet. Please try again in a minute.');
    }
    return {
      id: current.id,
      appointmentId: current.appointmentId,
      status: current.status,
      failureReason: current.failureReason,
    };
  }

  /** Asks the gateway for the real state of a payment and records it. */
  private async reconcile(payment: Payment): Promise<{ payment: Payment; state?: GatewayState }> {
    if (payment.status === PaymentStatus.SUCCEEDED && payment.refundReason && !payment.refundedAt) {
      await this.sendRefund(payment);
      return { payment: await this.reload(payment.id) };
    }
    if (!UNSETTLED.includes(payment.status) || !payment.gatewayPaymentId) return { payment };

    const state = await this.registry.get(payment.paymentGateway).getState(payment);
    if (state.status === 'paid') {
      await this.settle(payment, state);
    } else if (state.status === 'closed') {
      await this.prisma.payment.updateMany({
        where: { id: payment.id, status: { in: [PaymentStatus.PENDING, PaymentStatus.PROCESSING] } },
        data: { status: PaymentStatus.FAILED, failureReason: state.reason },
      });
    }
    return { payment: await this.reload(payment.id), state };
  }

  private reload(id: string): Promise<Payment> {
    return this.prisma.payment.findUniqueOrThrow({ where: { id } });
  }

  /** Records money that arrived and confirms the appointment, exactly once. */
  private async settle(payment: Payment, paid: Extract<GatewayState, { status: 'paid' }>): Promise<void> {
    if (!paid.amount.equals(payment.amount) || paid.currency.toUpperCase() !== payment.currency) {
      this.logger.error(
        `Payment ${payment.id}: expected ${payment.amount} ${payment.currency} but ` +
          `${payment.paymentGateway} took ${paid.amount} ${paid.currency}. Needs a manual check.`,
      );
      await this.prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentStatus.PROCESSING,
          failureReason: `Amount mismatch: the gateway took ${paid.amount} ${paid.currency}`,
          metadata: this.withChargeId(payment, paid.chargeId),
        },
      });
      // It is checked again on every webhook; one message is enough.
      if (payment.status !== PaymentStatus.PROCESSING) {
        await this.alertAdmins(
          payment,
          `${payment.paymentGateway} took ${paid.amount} ${paid.currency} instead of ${payment.amount} ${payment.currency}. ` +
            'The appointment is not confirmed. Compare the payment at the gateway, then refund or confirm it by hand.',
        );
      }
      return;
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const appointment = payment.appointmentId ? await this.lockAppointment(tx, payment.appointmentId) : null;

      const { count } = await tx.payment.updateMany({
        where: { id: payment.id, status: { in: UNSETTLED } },
        data: {
          status: PaymentStatus.SUCCEEDED,
          paidAt: new Date(),
          failureReason: null,
          metadata: this.withChargeId(payment, paid.chargeId),
        },
      });
      // Another webhook or tab got here first.
      if (count === 0 || !appointment) return null;

      const alreadyPaid = await tx.payment.count({
        where: { appointmentId: appointment.id, id: { not: payment.id }, status: PaymentStatus.SUCCEEDED, refundReason: null },
      });
      const refundReason = alreadyPaid
        ? 'The appointment was paid for twice'
        : PAYABLE.includes(appointment.status)
          ? null
          : 'The appointment was cancelled before the payment arrived';
      if (refundReason) {
        await tx.payment.update({ where: { id: payment.id }, data: { refundReason } });
        return { appointment, refund: true };
      }

      await tx.appointment.update({
        where: { id: appointment.id },
        data: { status: AppointmentStatus.CONFIRMED, paymentStatus: PaymentStatus.SUCCEEDED },
      });
      return { appointment, refund: false };
    });
    if (!result) return;

    if (result.refund) {
      await this.refundOrRetry(await this.reload(payment.id));
      return;
    }
    const amount = `${payment.amount} ${payment.currency}`;
    const data = { appointmentId: result.appointment.id, paymentId: payment.id };
    await this.notify({
      userId: payment.userId,
      type: 'payment_received',
      title: 'Payment received',
      body: `We received your payment of ${amount}. Your appointment ${result.appointment.bookingReference} is confirmed.`,
      data,
    });
    await this.notify({
      userId: result.appointment.consultant.userId,
      type: 'appointment_confirmed',
      title: 'New confirmed appointment',
      body: `Appointment ${result.appointment.bookingReference} has been paid for and is confirmed.`,
      data,
    });
  }

  /** Settling, cancelling and refunding one appointment wait for each other. */
  private async lockAppointment(tx: Prisma.TransactionClient, id: string) {
    await tx.$queryRaw`SELECT id FROM appointments WHERE id = ${id} FOR UPDATE`;
    return tx.appointment.findUnique({
      where: { id },
      select: { id: true, status: true, bookingReference: true, consultant: { select: { userId: true } } },
    });
  }

  private withChargeId(payment: Payment, chargeId: string): Prisma.InputJsonValue {
    return { ...(payment.metadata as Prisma.JsonObject), chargeId } as Prisma.InputJsonValue;
  }

  // ---------------------------------------------------------------------
  // Webhooks and background rechecks
  // ---------------------------------------------------------------------

  /** A failure is thrown on purpose: the gateway then sends the event again. */
  async handleWebhook(gatewayName: string, rawBody: Buffer, headers: IncomingHttpHeaders, body: unknown) {
    const gateway = gatewayName.toUpperCase() as PaymentGateway;
    if (!Object.values(PaymentGateway).includes(gateway)) throw new NotFoundException('Unknown payment gateway');

    const event = await this.registry.get(gateway).readWebhook(rawBody, headers);
    if (!event) throw new BadRequestException('Invalid webhook signature');

    // Every tenant has its own account at the gateway, which reports to the tenant's address.
    // So one tenant's account can never say anything about the payments of another.
    const tenantId = currentTenantId();
    const eventId = tenantId === MAIN_TENANT_ID ? event.id : `${tenantId}:${event.id}`;
    const key = { gateway_eventId: { gateway: gateway.toLowerCase(), eventId } };
    const record = await this.recordEvent(key, event.type, body as Prisma.InputJsonValue);
    if (record.processed) return { received: true, duplicate: true };

    try {
      const matches: Prisma.PaymentWhereInput[] = [];
      if (event.paymentId) matches.push({ id: event.paymentId });
      if (event.externalId) matches.push({ gatewayPaymentId: event.externalId });
      const payment = matches.length
        ? await this.prisma.payment.findFirst({ where: { paymentGateway: gateway, OR: matches } })
        : null;
      if (payment) await this.reconcile(payment);
      await this.prisma.platform.webhookEvent.update({
        where: key,
        data: { processed: true, processedAt: new Date(), errorMessage: null },
      });
      return { received: true, matched: Boolean(payment) };
    } catch (error) {
      await this.prisma.platform.webhookEvent.update({ where: key, data: { errorMessage: (error as Error).message } });
      throw error;
    }
  }

  private async recordEvent(
    key: { gateway_eventId: { gateway: string; eventId: string } },
    eventType: string,
    payload: Prisma.InputJsonValue,
  ) {
    try {
      return await this.prisma.platform.webhookEvent.upsert({
        where: key,
        create: { ...key.gateway_eventId, eventType, payload },
        update: {},
      });
    } catch (error) {
      // Two deliveries of the same event at the same moment. Both may carry on:
      // settle() only takes effect once.
      if ((error as { code?: string }).code !== 'P2002') throw error;
      return this.prisma.platform.webhookEvent.findUniqueOrThrow({ where: key });
    }
  }

  private async scheduleRecheck(job: PaymentRetryJob): Promise<void> {
    const delays = job.kind === 'refund' ? REFUND_RETRIES : CHECKOUT_RECHECKS;
    await this.queueService.addPaymentRetry(job, delays[job.attempt - 1]);
  }

  /** Runs from the queue: covers a missed webhook and a refund the gateway refused. */
  async recheck({ kind, paymentId, attempt }: PaymentRetryJob): Promise<void> {
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    if (!payment) return;

    let current = payment;
    try {
      ({ payment: current } = await this.reconcile(payment));
    } catch (error) {
      this.logger.warn(`${kind} recheck ${attempt} of payment ${paymentId} failed: ${(error as Error).message}`);
    }

    const refundOwed =
      current.status === PaymentStatus.SUCCEEDED && Boolean(current.refundReason) && !current.refundedAt;
    const unfinished = kind === 'refund' ? refundOwed : current.status === PaymentStatus.PENDING;
    if (!unfinished) return;

    const attempts = kind === 'refund' ? REFUND_RETRIES.length : CHECKOUT_RECHECKS.length;
    if (attempt < attempts) {
      await this.scheduleRecheck({ kind, paymentId, attempt: attempt + 1 });
    } else if (kind === 'refund') {
      this.logger.error(`Refund of payment ${paymentId} still fails after ${attempts} attempts. Needs a manual refund.`);
      await this.alertAdmins(
        current,
        `The refund of ${current.amount} ${current.currency} still fails after ${attempts} attempts. ` +
          `The customer is waiting for this money: refund it by hand at ${current.paymentGateway}.`,
      );
    } else {
      await this.prisma.payment.updateMany({
        where: { id: paymentId, status: PaymentStatus.PENDING },
        data: { status: PaymentStatus.FAILED, failureReason: 'The checkout was never completed' },
      });
    }
  }

  // ---------------------------------------------------------------------
  // Refunds
  // ---------------------------------------------------------------------

  /** Refund by an administrator. Fails, and changes nothing, if the gateway refuses. */
  async refundPayment(paymentId: string, reason: string) {
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    if (!payment) throw new NotFoundException('Payment not found');
    if (payment.status !== PaymentStatus.SUCCEEDED) {
      throw new BadRequestException('Only succeeded payments can be refunded');
    }
    try {
      await this.sendRefund({ ...payment, refundReason: payment.refundReason ?? reason });
    } catch (error) {
      this.logger.error(`Refund of payment ${paymentId} failed: ${(error as Error).message}`);
      throw new BadGatewayException(`The refund was not made: ${(error as Error).message}`);
    }
    return this.reload(paymentId);
  }

  /** Marks what was paid for an appointment as owed back, inside the caller's transaction. */
  async markForRefund(tx: Prisma.TransactionClient, appointmentId: string, reason: string): Promise<void> {
    await tx.payment.updateMany({
      where: { appointmentId, status: PaymentStatus.SUCCEEDED, refundReason: null },
      data: { refundReason: reason },
    });
  }

  /** Sends the refunds marked above. What the gateway refuses now is retried later. */
  async sendMarkedRefunds(appointmentId: string): Promise<RefundOutcome> {
    const owed = await this.prisma.payment.findMany({
      where: { appointmentId, status: PaymentStatus.SUCCEEDED, refundReason: { not: null }, refundedAt: null },
    });
    if (owed.length === 0) return 'NONE';
    const sent = await Promise.all(owed.map((payment) => this.refundOrRetry(payment)));
    return sent.every(Boolean) ? 'REFUNDED' : 'PROCESSING';
  }

  private async refundOrRetry(payment: Payment): Promise<boolean> {
    try {
      await this.sendRefund(payment);
      return true;
    } catch (error) {
      this.logger.error(`Refund of payment ${payment.id} failed and will be retried: ${(error as Error).message}`);
      await this.scheduleRecheck({ kind: 'refund', paymentId: payment.id, attempt: 1 });
      return false;
    }
  }

  private async sendRefund(payment: Payment): Promise<void> {
    const chargeId = (payment.metadata as Prisma.JsonObject | null)?.chargeId;
    if (typeof chargeId !== 'string') throw new Error('No gateway charge is recorded for this payment');

    await this.registry.get(payment.paymentGateway).refund(payment, chargeId);

    const { count } = await this.prisma.payment.updateMany({
      where: { id: payment.id, status: PaymentStatus.SUCCEEDED },
      data: {
        status: PaymentStatus.REFUNDED,
        refundedAmount: payment.amount,
        refundReason: payment.refundReason,
        refundedAt: new Date(),
      },
    });
    if (count === 0) return;

    if (payment.appointmentId) {
      // A duplicate payment being returned leaves the appointment paid.
      const stillPaid = await this.prisma.payment.count({
        where: { appointmentId: payment.appointmentId, status: PaymentStatus.SUCCEEDED, refundReason: null },
      });
      if (stillPaid === 0) {
        await this.prisma.appointment.update({
          where: { id: payment.appointmentId },
          data: { paymentStatus: PaymentStatus.REFUNDED },
        });
      }
    }
    await this.notify({
      userId: payment.userId,
      type: 'payment_refunded',
      title: 'Refund sent',
      body: `We refunded ${payment.amount} ${payment.currency}. It can take a few days to appear in your account.`,
      data: { appointmentId: payment.appointmentId, paymentId: payment.id },
    });
  }

  // ---------------------------------------------------------------------
  // Lists and helpers
  // ---------------------------------------------------------------------

  /** What a customer may see of their payments: no fees, shares or gateway data. */
  async getUserPayments(userId: string, { page = 1, limit = 20 }: ListPaymentsQueryDto) {
    const where = { userId };
    const [items, total] = await Promise.all([
      this.prisma.payment.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          paymentReference: true,
          appointmentId: true,
          amount: true,
          currency: true,
          status: true,
          paymentGateway: true,
          refundedAmount: true,
          paidAt: true,
          createdAt: true,
          appointment: {
            select: {
              bookingReference: true,
              consultant: { select: { user: { select: { firstName: true, lastName: true } } } },
            },
          },
        },
      }),
      this.prisma.payment.count({ where }),
    ]);
    return { items, total, page, limit, pages: Math.ceil(total / limit) };
  }

  async getAllPayments(query: ListPaymentsQueryDto) {
    return this.listPayments({}, query);
  }

  private async listPayments(where: Prisma.PaymentWhereInput, { page = 1, limit = 20 }: ListPaymentsQueryDto) {
    const [items, total] = await Promise.all([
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

  /** The admin-editable platform setting wins; the environment value is the fallback. */
  private async resolveFeePercentage(): Promise<number> {
    const fromSettings = await this.platformSettings.getNumber('payment.platform_fee_percentage', NaN);
    if (Number.isFinite(fromSettings)) return fromSettings;
    return this.config.get<number>('payment.platformFeePercentage') ?? 0;
  }

  /** Something about money that only a person can put right. */
  private async alertAdmins({ id, paymentReference }: Payment, problem: string): Promise<void> {
    try {
      // All payments go through the accounts of the platform, so its staff has to know.
      await this.sites.run(MAIN_TENANT_ID, async () => {
        const admins = await this.prisma.user.findMany({
          where: { role: UserRole.SUPER_ADMIN, status: 'ACTIVE', deletedAt: null },
          select: { id: true },
        });
        for (const admin of admins) {
          await this.notify({
            userId: admin.id,
            type: 'payment_problem',
            title: 'A payment needs your attention',
            body: `Payment ${paymentReference}: ${problem}`,
            data: { paymentId: id },
            priority: 'high',
          });
        }
      });
    } catch (error) {
      this.logger.error(`Admins could not be told about payment ${id}: ${(error as Error).message}`);
    }
  }

  /** A message that cannot be queued must not undo a payment. */
  private async notify(job: Omit<NotificationJob, 'channels'>): Promise<void> {
    try {
      await this.queueService.addNotification({ ...job, channels: ['in_app', 'email'] });
    } catch (error) {
      this.logger.error(`Notification ${job.type} could not be queued: ${(error as Error).message}`);
    }
  }
}
