import { BadGatewayException, BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PaymentsService } from './payments.service';

const FUTURE = new Date(Date.now() + 86_400_000);

/** Rows live in memory so the tests check what ends up stored. */
function setup(options: { appointment?: any; payments?: any[] } = {}) {
  const appointment = {
    id: 'apt-1',
    userId: 'user-1',
    status: 'PENDING',
    paymentStatus: 'PENDING',
    scheduledAt: FUTURE,
    createdAt: new Date(),
    amountCharged: new Prisma.Decimal('100'),
    currency: 'usd',
    bookingReference: 'BK1',
    user: { email: 'a@example.test' },
    consultant: { userId: 'cons-user', user: { firstName: 'Asha', lastName: 'Rao' } },
    ...options.appointment,
  };
  const payments: any[] = (options.payments ?? []).map((payment, index) => ({
    id: `old-${index}`,
    userId: 'user-1',
    appointmentId: 'apt-1',
    paymentGateway: 'STRIPE',
    gatewayPaymentId: `cs_old_${index}`,
    amount: new Prisma.Decimal('100'),
    currency: 'USD',
    status: 'PENDING',
    refundReason: null,
    refundedAt: null,
    metadata: {},
    ...payment,
  }));
  const events: any[] = [];

  const matches = (row: any, where: any): boolean =>
    Object.entries(where).every(([key, value]: [string, any]) => {
      if (key === 'OR') return value.some((option: any) => matches(row, option));
      if (value && typeof value === 'object' && !(value instanceof Date)) {
        if ('in' in value) return value.in.includes(row[key]);
        if ('not' in value) return row[key] !== value.not;
      }
      return row[key] === value;
    });
  const find = async ({ where }: any) => {
    const row = payments.find((candidate) => matches(candidate, where));
    return row ? { ...row } : null;
  };
  const prisma: any = {
    appointment: {
      findFirst: jest.fn(async ({ where }: any) => (matches(appointment, where) ? { ...appointment } : null)),
      findUnique: jest.fn(async () => ({ ...appointment })),
      update: jest.fn(async ({ data }: any) => Object.assign(appointment, data)),
    },
    payment: {
      create: jest.fn(async ({ data }: any) => {
        payments.push({ id: `new-${payments.length}`, refundReason: null, refundedAt: null, metadata: {}, ...data });
        return { ...payments[payments.length - 1] };
      }),
      findFirst: jest.fn(find),
      findUnique: jest.fn(find),
      findUniqueOrThrow: jest.fn(find),
      findMany: jest.fn(async ({ where }: any) => payments.filter((row) => matches(row, where)).map((row) => ({ ...row }))),
      count: jest.fn(async ({ where }: any) => payments.filter((row) => matches(row, where)).length),
      update: jest.fn(async ({ where, data }: any) => Object.assign(payments.find((row) => matches(row, where)), data)),
      updateMany: jest.fn(async ({ where, data }: any) => {
        const rows = payments.filter((row) => matches(row, where));
        rows.forEach((row) => Object.assign(row, data));
        return { count: rows.length };
      }),
    },
    webhookEvent: {
      upsert: jest.fn(async ({ where, create }: any) => {
        let event = events.find((row) => row.eventId === where.gateway_eventId.eventId);
        if (!event) events.push((event = { processed: false, ...create }));
        return { ...event };
      }),
      update: jest.fn(async ({ where, data }: any) =>
        Object.assign(events.find((row) => row.eventId === where.gateway_eventId.eventId), data),
      ),
    },
    $queryRaw: jest.fn(),
  };
  prisma.user = { findMany: jest.fn().mockResolvedValue([{ id: 'admin-1' }]) };
  prisma.$transaction = jest.fn(async (work: any) => work(prisma));

  const provider = {
    gateway: 'STRIPE',
    method: 'STRIPE_CARD',
    createCheckout: jest.fn().mockResolvedValue({ externalId: 'cs_new', action: { redirectUrl: 'https://pay.test/new' } }),
    getState: jest.fn(),
    refund: jest.fn().mockResolvedValue(undefined),
    readWebhook: jest.fn(),
  };
  const queue = { addPaymentRetry: jest.fn(), addNotification: jest.fn() };
  const service = new PaymentsService(
    prisma,
    { get: (key: string) => ({ 'payment.platformFeePercentage': 10, 'app.frontendUrl': 'https://site.test' })[key] } as any,
    queue as any,
    { getNumber: async (_key: string, fallback: number) => fallback } as any,
    { get: () => provider, getEnabledGateways: () => ['STRIPE'] } as any,
    { run: (_: string, work: () => unknown) => work() } as any,
  );
  prisma.platform = prisma;
  return { service, provider, queue, payments, appointment, events };
}

const paid = (amount = '100', currency = 'USD') => ({
  status: 'paid',
  chargeId: 'pi_1',
  amount: new Prisma.Decimal(amount),
  currency,
});
const request = { appointmentId: 'apt-1', gateway: 'STRIPE' } as any;

describe('PaymentsService', () => {
  describe('createCheckout', () => {
    it('charges the price stored on the appointment and splits the fee', async () => {
      const { service, payments, provider } = setup();
      const result = await service.createCheckout('user-1', request);
      expect(result).toEqual({ paymentId: payments[0].id, gateway: 'STRIPE', redirectUrl: 'https://pay.test/new' });
      expect(payments[0]).toMatchObject({ status: 'PENDING', currency: 'USD', gatewayPaymentId: 'cs_new' });
      expect([payments[0].amount, payments[0].platformFee, payments[0].consultantEarning].map(String)).toEqual(['100', '10', '90']);
      expect(provider.createCheckout.mock.calls[0][0].successUrl).toBe(
        `https://site.test/appointments/apt-1?payment=${payments[0].id}`,
      );
    });

    it.each([
      ['someone else’s appointment', { userId: 'user-2' }],
      ['a cancelled appointment', { status: 'CANCELLED' }],
      ['an appointment in the past', { scheduledAt: new Date(0) }],
      ['a free appointment', { amountCharged: new Prisma.Decimal(0) }],
    ])('refuses %s', async (_name, appointment) => {
      const { service, payments } = setup({ appointment });
      await expect(service.createCheckout('user-1', request)).rejects.toThrow();
      expect(payments).toHaveLength(0);
    });

    it('refuses to charge twice, also when the first payment only just went through', async () => {
      const done = setup({ payments: [{ status: 'SUCCEEDED' }] });
      await expect(done.service.createCheckout('user-1', request)).rejects.toThrow(ConflictException);
      const pending = setup({ payments: [{}] });
      pending.provider.getState.mockResolvedValue(paid());
      await expect(pending.service.createCheckout('user-1', request)).rejects.toThrow(ConflictException);
      expect(pending.appointment.status).toBe('CONFIRMED');
    });

    it('continues an open checkout instead of starting another', async () => {
      const { service, provider } = setup({ payments: [{}] });
      provider.getState.mockResolvedValue({ status: 'open', action: { redirectUrl: 'https://pay.test/old' } });
      expect(await service.createCheckout('user-1', request)).toMatchObject({ paymentId: 'old-0', redirectUrl: 'https://pay.test/old' });
      expect(provider.createCheckout).not.toHaveBeenCalled();
    });

    it('marks the payment failed when the gateway does not answer', async () => {
      const { service, provider, payments } = setup();
      provider.createCheckout.mockRejectedValue(new Error('down'));
      await expect(service.createCheckout('user-1', request)).rejects.toThrow(BadGatewayException);
      expect(payments[0].status).toBe('FAILED');
    });
  });

  describe('confirmation', () => {
    it('stays pending as long as the gateway has no money', async () => {
      const { service, provider, appointment } = setup({ payments: [{}] });
      provider.getState.mockResolvedValue({ status: 'open' });
      expect(await service.confirmPayment('user-1', 'old-0')).toMatchObject({ status: 'PENDING' });
      expect(appointment.status).toBe('PENDING');
    });

    it('confirms the appointment and tells both sides once', async () => {
      const { service, provider, appointment, payments, queue } = setup({ payments: [{}] });
      provider.getState.mockResolvedValue(paid());
      await service.confirmPayment('user-1', 'old-0');
      await service.confirmPayment('user-1', 'old-0');
      expect(payments[0]).toMatchObject({ status: 'SUCCEEDED', metadata: { chargeId: 'pi_1' } });
      expect(appointment).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'SUCCEEDED' });
      expect(queue.addNotification).toHaveBeenCalledTimes(2);
    });

    it.each([['1', 'USD'], ['100', 'INR']])('does not accept %s %s for a 100 USD appointment', async (amount, currency) => {
      const { service, provider, appointment, payments } = setup({ payments: [{}] });
      provider.getState.mockResolvedValue(paid(amount, currency));
      await service.confirmPayment('user-1', 'old-0');
      expect(payments[0].status).toBe('PROCESSING');
      expect(appointment.status).toBe('PENDING');
    });

    it('returns money that arrives after a cancellation', async () => {
      const { service, provider, appointment, payments } = setup({ payments: [{}], appointment: { status: 'CANCELLED' } });
      provider.getState.mockResolvedValue(paid());
      await service.confirmPayment('user-1', 'old-0');
      expect(provider.refund).toHaveBeenCalledTimes(1);
      expect(payments[0].status).toBe('REFUNDED');
      expect(appointment.status).toBe('CANCELLED');
    });

    it('returns the second of two payments and leaves the appointment paid', async () => {
      const { service, provider, appointment, payments } = setup({
        payments: [{}, { status: 'SUCCEEDED' }],
        appointment: { status: 'CONFIRMED', paymentStatus: 'SUCCEEDED' },
      });
      provider.getState.mockResolvedValue(paid());
      await service.confirmPayment('user-1', 'old-0');
      expect(payments.map((payment) => payment.status)).toEqual(['REFUNDED', 'SUCCEEDED']);
      expect(appointment).toMatchObject({ status: 'CONFIRMED', paymentStatus: 'SUCCEEDED' });
    });
  });

  describe('webhooks', () => {
    const send = (service: PaymentsService) => service.handleWebhook('stripe', Buffer.from('{}'), {}, {});

    it('ignores a forged event', async () => {
      const { service, provider, events } = setup({ payments: [{}] });
      provider.readWebhook.mockResolvedValue(null);
      await expect(send(service)).rejects.toThrow(BadRequestException);
      expect(events).toHaveLength(0);
    });

    it('asks the gateway instead of trusting the event, and handles each event once', async () => {
      const { service, provider, payments } = setup({ payments: [{}] });
      provider.readWebhook.mockResolvedValue({ id: 'evt', type: 'checkout.session.completed', externalId: 'cs_old_0' });
      provider.getState.mockResolvedValue({ status: 'open' });
      await send(service);
      expect(payments[0].status).toBe('PENDING');
      expect(await send(service)).toMatchObject({ duplicate: true });
      expect(provider.getState).toHaveBeenCalledTimes(1);
    });

    it('fails, and stays unprocessed, when it could not be handled', async () => {
      const { service, provider, payments, events } = setup({ payments: [{}] });
      provider.readWebhook.mockResolvedValue({ id: 'evt', type: 'x', paymentId: 'old-0' });
      provider.getState.mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce(paid());
      await expect(send(service)).rejects.toThrow('timeout');
      expect(events[0]).toMatchObject({ processed: false, errorMessage: 'timeout' });
      await send(service);
      expect(payments[0].status).toBe('SUCCEEDED');
    });
  });

  describe('refunds', () => {
    const settled = { status: 'SUCCEEDED', metadata: { chargeId: 'pi_1' } };

    it('does not record a refund the gateway refused', async () => {
      const { service, provider, payments } = setup({ payments: [settled] });
      provider.refund.mockRejectedValue(new Error('insufficient balance'));
      await expect(service.refundPayment('old-0', 'asked')).rejects.toThrow('insufficient balance');
      expect(payments[0]).toMatchObject({ status: 'SUCCEEDED', refundReason: null });
    });

    it('refuses to refund a payment that never succeeded', async () => {
      await expect(setup({ payments: [{}] }).service.refundPayment('old-0', 'x')).rejects.toThrow(BadRequestException);
    });

    it('retries a refund owed after a cancellation until it works', async () => {
      const { service, provider, payments, queue, appointment } = setup({
        payments: [{ ...settled, refundReason: 'cancelled' }],
        appointment: { status: 'CANCELLED', paymentStatus: 'SUCCEEDED' },
      });
      provider.refund.mockRejectedValueOnce(new Error('down'));
      expect(await service.sendMarkedRefunds('apt-1')).toBe('PROCESSING');
      const job = queue.addPaymentRetry.mock.calls[0][0];
      expect(job).toEqual({ kind: 'refund', paymentId: 'old-0', attempt: 1 });
      await service.recheck(job);
      expect(payments[0].status).toBe('REFUNDED');
      expect(appointment.paymentStatus).toBe('REFUNDED');
    });
  });

  it('gives up on a checkout nobody finished', async () => {
    const { service, provider, payments, queue } = setup({ payments: [{}] });
    provider.getState.mockResolvedValue({ status: 'open' });
    await service.recheck({ kind: 'checkout', paymentId: 'old-0', attempt: 1 });
    expect(queue.addPaymentRetry).toHaveBeenCalledWith(expect.objectContaining({ attempt: 2 }), expect.any(Number));
    await service.recheck({ kind: 'checkout', paymentId: 'old-0', attempt: 4 });
    expect(payments[0].status).toBe('FAILED');
  });

  it('starts no checkout after the time to pay has run out', async () => {
    const { service, provider } = setup({ appointment: { createdAt: new Date(Date.now() - 31 * 60_000) } });
    await expect(service.createCheckout('user-1', request)).rejects.toThrow('run out');
    expect(provider.createCheckout).not.toHaveBeenCalled();
  });

  it('tells the admins when a refund fails for good, not before', async () => {
    const { service, provider, queue } = setup({
      payments: [{ status: 'SUCCEEDED', refundReason: 'Cancelled', metadata: { chargeId: 'pi_1' } }],
    });
    provider.refund.mockRejectedValue(new Error('gateway says no'));
    await service.recheck({ kind: 'refund', paymentId: 'old-0', attempt: 5 });
    expect(queue.addNotification).not.toHaveBeenCalled();
    await service.recheck({ kind: 'refund', paymentId: 'old-0', attempt: 6 });
    expect(queue.addNotification).toHaveBeenCalledTimes(1);
    expect(queue.addNotification.mock.calls[0][0]).toMatchObject({ userId: 'admin-1', type: 'payment_problem', priority: 'high' });
  });

  it('tells the admins once when the gateway took a different amount', async () => {
    const { service, provider, queue, payments, appointment } = setup({ payments: [{}] });
    provider.getState.mockResolvedValue(paid('90'));
    await service.confirmPayment('user-1', 'old-0');
    await service.confirmPayment('user-1', 'old-0');
    expect(payments[0].status).toBe('PROCESSING');
    expect(appointment.status).toBe('PENDING');
    expect(queue.addNotification).toHaveBeenCalledTimes(1);
  });
});
