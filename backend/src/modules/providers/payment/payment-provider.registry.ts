import { Injectable, Logger } from '@nestjs/common';
import { PaymentProvider, BasePaymentProvider } from './payment-provider.interface';
import { PaymentProviderSubType } from '../enums/provider.enums';
import { ProviderCredentials, ProviderDefinition } from '../interfaces/provider.interface';

@Injectable()
export class PaymentProviderRegistry {
  private readonly logger = new Logger(PaymentProviderRegistry.name);
  private providers = new Map<string, BasePaymentProvider>();
  private definitions = new Map<PaymentProviderSubType, ProviderDefinition>();

  constructor() {
    this.registerBuiltInProviders();
  }

  private registerBuiltInProviders(): void {
    this.registerDefinition({
      type: 'payment' as const,
      subType: PaymentProviderSubType.STRIPE,
      name: 'stripe',
      displayName: 'Stripe',
      description: 'Stripe payment platform',
      icon: 'stripe',
      documentationUrl: 'https://stripe.com/docs/api',
      credentialsSchema: [
        { key: 'secretKey', label: 'Secret Key', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'publishableKey', label: 'Publishable Key', type: 'string', required: true, encrypted: true, sensitive: true },
        { key: 'webhookSecret', label: 'Webhook Secret', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'apiVersion', label: 'API Version', type: 'string', required: false, defaultValue: '2024-04-10', encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: [
          'payments', 'refunds', 'customers', 'payment_methods', 'subscriptions',
          'invoices', 'checkout', 'payment_links', 'apple_pay', 'google_pay',
          'acss_debit', 'sepa_debit', 'ideal', 'bancontact', 'sofort', 'giropay',
          'eps', 'p24', 'multibanco', 'blik', 'konbini', 'affirm', 'afterpay',
          'klarna', 'wechat_pay', 'alipay', 'oxxo', 'boleto', 'pix'
        ],
        limitations: ['Requires Stripe account approval for certain payment methods'],
        supportedRegions: ['global'],
        supportedCurrencies: ['USD', 'EUR', 'GBP', 'INR', 'CAD', 'AUD', 'JPY', 'CHF', 'SGD', 'HKD'],
      },
      metadata: {
        version: '2024-04-10',
        rateLimits: { requestsPerSecond: 100, requestsPerMinute: 1000 },
      },
    });

    this.registerDefinition({
      type: 'payment' as const,
      subType: PaymentProviderSubType.RAZORPAY,
      name: 'razorpay',
      displayName: 'Razorpay',
      description: 'Razorpay payment gateway (India)',
      icon: 'razorpay',
      documentationUrl: 'https://razorpay.com/docs/api',
      credentialsSchema: [
        { key: 'keyId', label: 'Key ID', type: 'string', required: true, encrypted: true, sensitive: true },
        { key: 'keySecret', label: 'Key Secret', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'webhookSecret', label: 'Webhook Secret', type: 'password', required: true, encrypted: true, sensitive: true },
      ],
      capabilities: {
        features: [
          'payments', 'refunds', 'customers', 'orders', 'subscriptions',
          'invoices', 'payment_links', 'upi', 'netbanking', 'wallets',
          'emi', 'cardless_emi', 'paylater', 'card_tokenization'
        ],
        limitations: ['India only', 'Requires Indian business entity'],
        supportedRegions: ['IN'],
        supportedCurrencies: ['INR'],
      },
      metadata: {
        version: '1.0',
        rateLimits: { requestsPerSecond: 100 },
      },
    });

    this.registerDefinition({
      type: 'payment' as const,
      subType: PaymentProviderSubType.PAYPAL,
      name: 'paypal',
      displayName: 'PayPal',
      description: 'PayPal payment platform',
      icon: 'paypal',
      documentationUrl: 'https://developer.paypal.com/docs/api/overview/',
      credentialsSchema: [
        { key: 'clientId', label: 'Client ID', type: 'string', required: true, encrypted: true, sensitive: true },
        { key: 'clientSecret', label: 'Client Secret', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'webhookId', label: 'Webhook ID', type: 'string', required: false, encrypted: true, sensitive: true },
        { key: 'mode', label: 'Mode', type: 'select', required: true, options: [
          { value: 'sandbox', label: 'Sandbox' },
          { value: 'live', label: 'Live' },
        ], encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: [
          'payments', 'refunds', 'orders', 'subscriptions', 'billing_plans',
          'paypal_balance', 'credit_cards', 'venmo', 'paylater', 'apple_pay',
          'google_pay', 'local_payment_methods'
        ],
        limitations: ['Account approval required for some features'],
        supportedRegions: ['global'],
        supportedCurrencies: ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'INR'],
      },
      metadata: {
        version: '2.0',
        rateLimits: { requestsPerSecond: 100 },
      },
    });

    this.registerDefinition({
      type: 'payment' as const,
      subType: PaymentProviderSubType.PAYTM,
      name: 'paytm',
      displayName: 'Paytm',
      description: 'Paytm payment gateway (India)',
      icon: 'paytm',
      documentationUrl: 'https://developer.paytm.com/docs/',
      credentialsSchema: [
        { key: 'merchantId', label: 'Merchant ID', type: 'string', required: true, encrypted: true, sensitive: true },
        { key: 'merchantKey', label: 'Merchant Key', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'website', label: 'Website', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'channelId', label: 'Channel ID', type: 'string', required: false, defaultValue: 'WEB', encrypted: false, sensitive: false },
        { key: 'industryType', label: 'Industry Type', type: 'string', required: false, defaultValue: 'Retail', encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['payments', 'refunds', 'upi', 'wallet', 'netbanking', 'emi', 'postpaid'],
        limitations: ['India only', 'Requires Paytm merchant account'],
        supportedRegions: ['IN'],
        supportedCurrencies: ['INR'],
      },
      metadata: {
        version: '1.0',
        rateLimits: { requestsPerSecond: 50 },
      },
    });

    this.registerDefinition({
      type: 'payment' as const,
      subType: PaymentProviderSubType.PHONEPE,
      name: 'phonepe',
      displayName: 'PhonePe',
      description: 'PhonePe payment gateway (India)',
      icon: 'phonepe',
      documentationUrl: 'https://phonepe.github.io/phonepe-docs/',
      credentialsSchema: [
        { key: 'merchantId', label: 'Merchant ID', type: 'string', required: true, encrypted: true, sensitive: true },
        { key: 'saltKey', label: 'Salt Key', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'saltIndex', label: 'Salt Index', type: 'number', required: true, encrypted: true, sensitive: true },
        { key: 'env', label: 'Environment', type: 'select', required: true, options: [
          { value: 'uat', label: 'UAT' },
          { value: 'prod', label: 'Production' },
        ], encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['payments', 'refunds', 'upi', 'qr_code', 'subscriptions'],
        limitations: ['India only', 'UPI-focused'],
        supportedRegions: ['IN'],
        supportedCurrencies: ['INR'],
      },
      metadata: {
        version: '1.0',
        rateLimits: { requestsPerSecond: 100 },
      },
    });

    this.registerDefinition({
      type: 'payment' as const,
      subType: PaymentProviderSubType.CASHREE,
      name: 'cashfree',
      displayName: 'Cashfree',
      description: 'Cashfree payment gateway (India)',
      icon: 'cashfree',
      documentationUrl: 'https://developer.cashfree.com/',
      credentialsSchema: [
        { key: 'appId', label: 'App ID', type: 'string', required: true, encrypted: true, sensitive: true },
        { key: 'secretKey', label: 'Secret Key', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'env', label: 'Environment', type: 'select', required: true, options: [
          { value: 'sandbox', label: 'Sandbox' },
          { value: 'production', label: 'Production' },
        ], encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['payments', 'refunds', 'upi', 'wallet', 'netbanking', 'card', 'emi', 'paylater', 'subscriptions', 'payouts'],
        limitations: ['India only'],
        supportedRegions: ['IN'],
        supportedCurrencies: ['INR'],
      },
      metadata: {
        version: '2023-08-01',
        rateLimits: { requestsPerSecond: 100 },
      },
    });
  }

  registerDefinition(definition: ProviderDefinition): void {
    this.definitions.set(definition.subType as PaymentProviderSubType, definition);
  }

  getDefinition(subType: PaymentProviderSubType): ProviderDefinition | undefined {
    return this.definitions.get(subType);
  }

  getAllDefinitions(): ProviderDefinition[] {
    return Array.from(this.definitions.values());
  }

  registerProvider(id: string, provider: BasePaymentProvider): void {
    this.providers.set(id, provider);
    this.logger.log(`Registered payment provider: ${id}`);
  }

  getProvider(id: string): BasePaymentProvider | undefined {
    return this.providers.get(id);
  }

  getAllProviders(): BasePaymentProvider[] {
    return Array.from(this.providers.values());
  }

  removeProvider(id: string): boolean {
    return this.providers.delete(id);
  }

  async createProvider(
    subType: PaymentProviderSubType,
    credentials: ProviderCredentials,
    config?: Record<string, any>
  ): Promise<PaymentProvider> {
    const definition = this.definitions.get(subType);
    if (!definition) {
      throw new Error(`Payment provider type ${subType} not registered`);
    }
    return this.createProviderInstance(subType, credentials, config);
  }

  private async createProviderInstance(
    subType: PaymentProviderSubType,
    credentials: ProviderCredentials,
    config?: Record<string, any>
  ): Promise<PaymentProvider> {
    const definition = this.definitions.get(subType);
    return {
      id: `${subType}-${Date.now()}`,
      type: 'payment',
      subType,
      displayName: definition?.displayName || subType,
      initialize: async () => {},
      test: async () => ({ success: true, testedAt: new Date() }),
      healthCheck: async () => ({ healthy: true, lastCheck: new Date() }),
      getMetadata: () => definition?.metadata || { version: '1.0', rateLimits: { requestsPerSecond: 10 } },
      shutdown: async () => {},
      validateCredentials: () => ({ valid: true, errors: [] }),
      createPaymentIntent: async () => ({ success: true, paymentId: 'mock', status: 'succeeded' }),
      confirmPaymentIntent: async () => ({ success: true, paymentId: 'mock', status: 'succeeded' }),
      capturePayment: async () => ({ success: true, paymentId: 'mock', status: 'succeeded' }),
      cancelPaymentIntent: async () => ({ success: true, paymentId: 'mock', status: 'canceled' }),
      refundPayment: async () => ({ success: true, refundId: 'mock', status: 'succeeded' }),
      getPayment: async () => ({ success: true, paymentId: 'mock', status: 'succeeded' }),
      listPayments: async () => ({ payments: [], total: 0, hasMore: false }),
      createCustomer: async () => ({ success: true, customerId: 'mock' }),
      getCustomer: async () => ({ success: true, customerId: 'mock' }),
      updateCustomer: async () => ({ success: true, customerId: 'mock' }),
      deleteCustomer: async () => {},
      attachPaymentMethod: async () => ({ success: true }),
      detachPaymentMethod: async () => {},
      listPaymentMethods: async () => [],
      constructWebhookEvent: (payload, sig) => ({ id: 'mock', type: 'test', payload: {}, timestamp: new Date() }),
      handleWebhookEvent: async () => ({ processed: true }),
      getSupportedPaymentMethods: async () => ['card', 'upi', 'netbanking'],
      calculateFees: async (amount, currency) => ({ amount, currency, fee: Math.round(amount * 0.02), netAmount: amount - Math.round(amount * 0.02) }),
    };
  }
}