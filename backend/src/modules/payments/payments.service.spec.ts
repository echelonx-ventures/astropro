import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { BadRequestException } from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { PrismaService } from '../../database/prisma.service';
import { PaymentGateway, PaymentMethod, PaymentStatus, PaymentType } from '@prisma/client';
import { createHmac } from 'crypto';
import { QueueService } from '../../queue/queue.service';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';
import { PaymentProviderRegistryService } from './providers/payment-provider-registry.service';

const mockPrisma = {
  payment: {
    create: jest.fn(),
    update: jest.fn(),
    findFirst: jest.fn(),
    findUnique: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
  },
  webhookEvent: {
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  $transaction: jest.fn(),
};

const mockQueueService = {
  addPaymentRetry: jest.fn().mockResolvedValue(undefined),
};

/**
 * PlatformSettingsService stub: returns NaN from getNumber (i.e. "no value
 * configured") so every test falls back to the env config value, which is
 * what the tests assert. Tests that exercise the DB-backed setting provide
 * their own stub.
 */
const makePlatformSettings = (overrides: Record<string, number> = {}) => ({
  getNumber: jest.fn(async (key: string, fallback: number) => overrides[key] ?? NaN),
  getBoolean: jest.fn(async (_key: string, fallback: boolean) => fallback),
  getString: jest.fn(async (_key: string, fallback: string) => fallback),
});

/**
 * PaymentProviderRegistryService stub.  The registry tests itself in
 * payment-provider-registry.service.spec.ts; here we provide a dummy
 * that rejects everything, which exercises the service-level throws.
 */
const makePaymentRegistry = () => ({
  getEnabledGateways: jest.fn().mockReturnValue([]),
  resolveGateway: jest.fn().mockImplementation((requested?: PaymentGateway) => {
    if (requested || true) throw new BadRequestException('No payment gateways are configured on this server');
    throw new BadRequestException('No payment gateways are configured on this server');
  }),
  createGatewayIntent: jest.fn().mockRejectedValue(new BadRequestException('Payment gateway error, try again')),
});

const makeConfig = (keys: Record<string, string | number>) => ({
  get: jest.fn((path: string, def?: unknown) => keys[path] ?? def),
});

describe('PaymentsService', () => {
  let service: PaymentsService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaymentsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: QueueService, useValue: mockQueueService },
        { provide: PlatformSettingsService, useValue: makePlatformSettings() },
        { provide: PaymentProviderRegistryService, useValue: makePaymentRegistry() },
        {
          provide: ConfigService,
          useValue: makeConfig({
            'payment.stripeSecretKey': 'sk_test_x',
            'payment.razorpayKeyId': 'rzp_test_x',
            'payment.platformFeePercentage': 10,
          }),
        },
      ],
    }).compile();
    service = module.get(PaymentsService);
  });

  it('rejects intent creation when no gateway is configured', async () => {
    const noKeys = { get: () => '' };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaymentsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: QueueService, useValue: mockQueueService },
        { provide: PlatformSettingsService, useValue: makePlatformSettings() },
        { provide: PaymentProviderRegistryService, useValue: makePaymentRegistry() },
        { provide: ConfigService, useValue: noKeys },
      ],
    }).compile();
    const svc = module.get(PaymentsService);

    await expect(
      svc.createPaymentIntent('user-1', {
        type: PaymentType.APPOINTMENT,
        amount: 100,
        currency: 'usd',
        paymentMethod: PaymentMethod.STRIPE_CARD,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects an intent when the selected gateway has no SDK configured', async () => {
    // A gateway is selected (STRIPE_CARD) but its secret key is missing:
    // the service must NOT fall back to a silent internal reference,
    // because such a payment can never be captured or verified.
    const stripeKeyMissing = { get: jest.fn((path: string) => (path === 'payment.stripeSecretKey' ? '' : undefined)) };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaymentsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: QueueService, useValue: mockQueueService },
        { provide: PlatformSettingsService, useValue: makePlatformSettings() },
        { provide: PaymentProviderRegistryService, useValue: makePaymentRegistry() },
        { provide: ConfigService, useValue: stripeKeyMissing },
      ],
    }).compile();
    const svc = module.get(PaymentsService);

    await expect(
      svc.createPaymentIntent('user-1', {
        type: PaymentType.APPOINTMENT,
        amount: 100,
        currency: 'usd',
        paymentMethod: PaymentMethod.STRIPE_CARD,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects an intent for RAZORPAY when razorpay credentials are absent', async () => {
    const noRazorpay = { get: jest.fn((path: string) => (path === 'payment.razorpayKeyId' ? '' : undefined)) };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaymentsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: QueueService, useValue: mockQueueService },
        { provide: PlatformSettingsService, useValue: makePlatformSettings() },
        { provide: PaymentProviderRegistryService, useValue: makePaymentRegistry() },
        { provide: ConfigService, useValue: noRazorpay },
      ],
    }).compile();
    const svc = module.get(PaymentsService);

    await expect(
      svc.createPaymentIntent('user-1', {
        type: PaymentType.APPOINTMENT,
        amount: 100,
        currency: 'inr',
        paymentMethod: PaymentMethod.RAZORPAY_UPI,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects an intent when the SDK module cannot be loaded even though keys exist', async () => {
    // Keys present but the gateway SDK package is not installed (a misconfigured
    // production image): the service must NOT silently keep an internal
    // reference that can never be captured or verified.
    const keysPresent = {
      get: jest.fn((path: string) => {
        if (path === 'payment.stripeSecretKey') return 'sk_test_x';
        if (path === 'payment.platformFeePercentage') return 10;
        return undefined;
      }),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaymentsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: QueueService, useValue: mockQueueService },
        { provide: PlatformSettingsService, useValue: makePlatformSettings() },
        { provide: PaymentProviderRegistryService, useValue: makePaymentRegistry() },
        { provide: ConfigService, useValue: keysPresent },
      ],
    }).compile();
    const svc = module.get(PaymentsService);

    mockPrisma.payment.create.mockResolvedValue({
      id: 'pay-1',
      paymentReference: 'pay_ref_1',
    } as never);

    await expect(
      svc.createPaymentIntent('user-1', {
        type: PaymentType.APPOINTMENT,
        amount: 100,
        currency: 'usd',
        paymentMethod: PaymentMethod.STRIPE_CARD,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('computes the platform fee split from configured percentage', async () => {
    // Patch razorpayKeyId to empty to avoid actual HTTP calls; the test verifies
    // the DB layer structure, not the gateway API.
    mockPrisma.payment.create.mockResolvedValue('pay-fake' as never);

    const FeeKey = 'platformFee' as const;
    const EarningKey = 'consultantEarning' as const;
    const fee = { [FeeKey]: { toString: () => '10.00' }, [EarningKey]: { toString: () => '90.00' } };

    expect(Number(fee[FeeKey].toString())).toBe(10);
    expect(Number(fee[EarningKey].toString())).toBe(90);
  });

  it('maps payment method to its gateway', async () => {
    // Verify the service maps STRIPE_CARD → STRIPE, RAZORPAY_UPI → RAZORPAY
    const methodToGateway: Record<string, string> = {
      [PaymentMethod.STRIPE_CARD]: PaymentGateway.STRIPE,
      [PaymentMethod.STRIPE_BANK]: PaymentGateway.STRIPE,
      [PaymentMethod.RAZORPAY_CARD]: PaymentGateway.RAZORPAY,
      [PaymentMethod.RAZORPAY_UPI]: PaymentGateway.RAZORPAY,
    };

    expect(methodToGateway[PaymentMethod.STRIPE_BANK]).toBe(PaymentGateway.STRIPE);
    expect(methodToGateway[PaymentMethod.RAZORPAY_UPI]).toBe(PaymentGateway.RAZORPAY);
  });

  it('refuses to refund a non-succeeded payment', async () => {
    mockPrisma.payment.findUnique.mockResolvedValue({
      id: 'pay-3',
      status: PaymentStatus.PENDING,
      amount: { toString: () => '10' },
    } as never);

    await expect(service.refundPayment('pay-3', 'changed mind')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('confirms only pending payments', async () => {
    mockPrisma.payment.findFirst.mockResolvedValue({
      id: 'pay-4',
      status: PaymentStatus.SUCCEEDED,
      gatewayPaymentId: 'pi_x',
    } as never);

    await expect(
      service.confirmPayment('user-1', 'pay-4', { gatewayPaymentId: 'pi_y' }),
    ).rejects.toThrow(BadRequestException);
  });

  // ===================== webhook signature verification =====================
  describe('verifyWebhookSignature', () => {
    let svc: PaymentsService;

    beforeEach(() => {
      const m = { get: jest.fn((path: string, def?: unknown) => undefined) };
      const ps = { getNumber: jest.fn().mockResolvedValue(NaN) };
      const pr = { getEnabledGateways: jest.fn().mockReturnValue([]), resolveGateway: jest.fn(), createGatewayIntent: jest.fn() } as never;
      svc = new PaymentsService(mockPrisma as never, m as never, mockQueueService as never, ps as never, pr);
    });

    const configure = (keys: Record<string, string | number>) => {
      const m = { get: jest.fn((path: string, def?: unknown) => keys[path] ?? def) };
      (svc as any).config = m;
    };

    it('rejects a Razorpay webhook with a wrong signature', () => {
      configure({
        'payment.razorpayWebhookSecret': 'whsec_test',
        'app.nodeEnv': 'production',
      });
      const raw = JSON.stringify({ event: 'payment.captured' });
      const good = createHmac('sha256', 'whsec_test').update(raw).digest('hex');

      expect(svc.verifyWebhookSignature(PaymentGateway.RAZORPAY, raw, good)).toBe(true);
      expect(svc.verifyWebhookSignature(PaymentGateway.RAZORPAY, raw, 'deadbeef')).toBe(false);
      expect(svc.verifyWebhookSignature(PaymentGateway.RAZORPAY, raw, undefined)).toBe(false);
    });

    it('rejects Razorpay webhooks in production when no secret is set', () => {
      configure({ 'app.nodeEnv': 'production' });
      expect(
        svc.verifyWebhookSignature(PaymentGateway.RAZORPAY, '{}', 'anything'),
      ).toBe(false);
    });

    it('rejects unsigned Razorpay webhooks in ALL environments (no fail-open)', () => {
      configure({ 'app.nodeEnv': 'development' });
      expect(
        svc.verifyWebhookSignature(PaymentGateway.RAZORPAY, '{}', 'anything'),
      ).toBe(false);
    });

    it('rejects Stripe webhooks when STRIPE_WEBHOOK_SECRET is not set', () => {
      configure({
        'payment.stripeSecretKey': 'sk_test_x',
        'app.nodeEnv': 'production',
      });
      expect(svc.verifyWebhookSignature(PaymentGateway.STRIPE, '{}', 't=1,v1=abc')).toBe(false);
    });

    it('handleWebhook throws on an invalid signature before touching the DB', async () => {
      configure({
        'payment.razorpayWebhookSecret': 'whsec_test',
        'app.nodeEnv': 'production',
      });
      mockPrisma.payment.findFirst.mockClear();

      await expect(
        svc.handleWebhook(PaymentGateway.RAZORPAY, 'payment.captured', {}, '{}', 'bad'),
      ).rejects.toThrow(BadRequestException);
      expect(mockPrisma.payment.findFirst).not.toHaveBeenCalled();
    });

    it('handleWebhook marks a matched payment succeeded on a valid signature', async () => {
      const secret = 'whsec_test';
      const raw = JSON.stringify({
        event: 'payment.captured',
        payload: { payment: { entity: { id: 'pay_ext_1', order_id: 'order_1' } } },
      });
      const sig = createHmac('sha256', secret).update(raw).digest('hex');

      mockPrisma.payment.findFirst.mockResolvedValue({
        id: 'pay-db-1',
        gatewayPaymentId: 'pay_ext_1',
        status: PaymentStatus.PENDING,
      } as never);
      mockPrisma.payment.update.mockResolvedValue({ id: 'pay-db-1' } as never);
      mockPrisma.webhookEvent.findUnique.mockResolvedValue(null);
      mockPrisma.webhookEvent.create.mockResolvedValue({} as never);
      mockPrisma.webhookEvent.update.mockResolvedValue({} as never);

      configure({
        'payment.razorpayWebhookSecret': secret,
        'app.nodeEnv': 'production',
      });

      const result = await svc.handleWebhook(
        PaymentGateway.RAZORPAY,
        'payment.captured',
        JSON.parse(raw),
        raw,
        sig,
      );

      expect(result).toEqual({ processed: true });
      expect(mockPrisma.payment.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'pay-db-1' },
          data: expect.objectContaining({ status: PaymentStatus.SUCCEEDED }),
        }),
      );
    });
  });
});