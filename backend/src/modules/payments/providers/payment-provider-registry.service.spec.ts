import { Test, TestingModule } from '@nestjs/testing';
import { PaymentProviderRegistryService } from './payment-provider-registry.service';
import { PaymentGateway } from '@prisma/client';
import { ConfigService } from '@nestjs/config';
import { BadRequestException } from '@nestjs/common';

function makeConfig(overrides: Record<string, string | undefined> = {}): ConfigService {
  const env: Record<string, string | undefined> = {
    'payment.stripeSecretKey': 'sk_test_',
    'payment.razorpayKeyId': 'rzp_test_',
    'payment.paypalClientId': 'paypal_client_',
    ...overrides,
  };
  return { get: jest.fn((key: string, fallback?: unknown) => env[key] ?? fallback) } as any;
}

describe('PaymentProviderRegistryService', () => {
  let service: PaymentProviderRegistryService;
  let config: ConfigService;

  const dto: any = {
    appointmentId: 'apt-1',
    type: 'APPOINTMENT',
    amount: 1000,
    currency: 'USD',
    paymentGateway: undefined,
    paymentMethod: 'STRIPE_CARD',
    taxRate: 0,
    taxType: undefined,
    metadata: undefined,
    subscriptionId: undefined,
    userId: 'user-1',
  };

  beforeEach(async () => {
    config = makeConfig();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaymentProviderRegistryService,
        { provide: ConfigService, useValue: config },
      ],
    }).compile();

    service = module.get<PaymentProviderRegistryService>(PaymentProviderRegistryService);
  });

  describe('getEnabledGateways', () => {
    it('returns all three gateways when all env keys are set', () => {
      const gateways = service.getEnabledGateways();
      expect(gateways).toContain(PaymentGateway.STRIPE);
      expect(gateways).toContain(PaymentGateway.RAZORPAY);
      expect(gateways).toContain(PaymentGateway.PAYPAL);
    });

    it('omits Stripe when its key is missing', () => {
      config.get = jest.fn((key: string, fallback?: unknown) => {
        if (key === 'payment.stripeSecretKey') return undefined;
        if (key === 'payment.razorpayKeyId') return 'rzp_test_';
        if (key === 'payment.paypalClientId') return 'paypal_client_';
        return fallback;
      });
      const gateways = service.getEnabledGateways();
      expect(gateways).not.toContain(PaymentGateway.STRIPE);
      expect(gateways).toContain(PaymentGateway.RAZORPAY);
      expect(gateways).toContain(PaymentGateway.PAYPAL);
    });

    it('returns empty when no env keys are set', () => {
      config.get = jest.fn(() => undefined);
      expect(service.getEnabledGateways()).toEqual([]);
    });
  });

  describe('resolveGateway', () => {
    it('prefers the explicitly requested gateway', () => {
      expect(service.resolveGateway(PaymentGateway.RAZORPAY)).toBe(PaymentGateway.RAZORPAY);
    });

    it('maps paymentMethod to a gateway when no explicit request', () => {
      expect(service.resolveGateway(undefined, 'STRIPE_CARD')).toBe(PaymentGateway.STRIPE);
    });

    it('falls back to the first enabled gateway when nothing is requested', () => {
      expect(service.resolveGateway()).toBe(PaymentGateway.STRIPE);
    });

    it('throws when no gateways are configured', () => {
      config.get = jest.fn(() => undefined);
      expect(() => service.resolveGateway()).toThrow(BadRequestException);
    });

    it('throws when requested gateway is not enabled', () => {
      config.get = jest.fn((key: string, _?: unknown) => {
        if (key === 'payment.stripeSecretKey') return 'sk_test_';
        return undefined;
      });
      expect(() => service.resolveGateway(PaymentGateway.PAYPAL)).toThrow(BadRequestException);
    });
  });

  describe('gatewayForMethod', () => {
    it('returns STRIPE for STRIPE_CARD and STRIPE_BANK', () => {
      expect(service.gatewayForMethod('STRIPE_CARD')).toBe(PaymentGateway.STRIPE);
      expect(service.gatewayForMethod('STRIPE_BANK')).toBe(PaymentGateway.STRIPE);
    });
    it('returns RAZORPAY for RAZORPAY_UPI and RAZORPAY_CARD', () => {
      expect(service.gatewayForMethod('RAZORPAY_UPI')).toBe(PaymentGateway.RAZORPAY);
      expect(service.gatewayForMethod('RAZORPAY_CARD')).toBe(PaymentGateway.RAZORPAY);
    });
    it('returns PAYPAL for PAYPAL', () => {
      expect(service.gatewayForMethod('PAYPAL')).toBe(PaymentGateway.PAYPAL);
    });
    it('returns null for an unknown method', () => {
      expect(service.gatewayForMethod('UNKNOWN')).toBeNull();
    });
  });

  describe('createGatewayIntent', () => {
    it('throws BadRequestException for a disabled gateway (SDK not configured)', async () => {
      config.get = jest.fn(() => undefined);
      await expect(
        service.createGatewayIntent(PaymentGateway.STRIPE, dto, 'ref-1'),
      ).rejects.toThrow(BadRequestException);
    });
  });
});