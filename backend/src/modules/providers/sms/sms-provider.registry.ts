import { Injectable, Logger } from '@nestjs/common';
import { SmsProvider, BaseSmsProvider } from './sms-provider.interface';
import { SmsProviderSubType } from '../enums/provider.enums';
import { ProviderCredentials, ProviderDefinition } from '../interfaces/provider.interface';

@Injectable()
export class SmsProviderRegistry {
  private readonly logger = new Logger(SmsProviderRegistry.name);
  private providers = new Map<string, BaseSmsProvider>();
  private definitions = new Map<SmsProviderSubType, ProviderDefinition>();

  constructor() {
    this.registerBuiltInProviders();
  }

  private registerBuiltInProviders(): void {
    this.registerDefinition({
      type: 'sms' as const,
      subType: SmsProviderSubType.TWILIO,
      name: 'twilio',
      displayName: 'Twilio',
      description: 'Twilio SMS and MMS',
      icon: 'twilio',
      documentationUrl: 'https://www.twilio.com/docs/sms/api',
      credentialsSchema: [
        { key: 'accountSid', label: 'Account SID', type: 'string', required: true, encrypted: true, sensitive: true },
        { key: 'authToken', label: 'Auth Token', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'fromNumber', label: 'From Number', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'messagingServiceSid', label: 'Messaging Service SID', type: 'string', required: false, encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['sms', 'mms', 'bulk', 'templates', 'status_callbacks', 'short_codes', 'alphanumeric_sender', 'whatsapp'],
        supportedRegions: ['global'],
        supportedCurrencies: ['USD'],
      },
      metadata: {
        version: '1.0',
        rateLimits: { requestsPerSecond: 100, dailyLimit: 10000 },
      },
    });

    this.registerDefinition({
      type: 'sms' as const,
      subType: SmsProviderSubType.VONAGE,
      name: 'vonage',
      displayName: 'Vonage (Nexmo)',
      description: 'Vonage SMS API',
      icon: 'vonage',
      documentationUrl: 'https://developer.vonage.com/messaging/sms/overview',
      credentialsSchema: [
        { key: 'apiKey', label: 'API Key', type: 'string', required: true, encrypted: true, sensitive: true },
        { key: 'apiSecret', label: 'API Secret', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'fromNumber', label: 'From Number', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'applicationId', label: 'Application ID', type: 'string', required: false, encrypted: true, sensitive: true },
      ],
      capabilities: {
        features: ['sms', 'bulk', 'templates', 'delivery_receipts', 'inbound', 'viber', 'whatsapp'],
        supportedRegions: ['global'],
      },
      metadata: {
        version: '1.0',
        rateLimits: { requestsPerSecond: 30 },
      },
    });

    this.registerDefinition({
      type: 'sms' as const,
      subType: SmsProviderSubType.PLIVO,
      name: 'plivo',
      displayName: 'Plivo',
      description: 'Plivo SMS API',
      icon: 'plivo',
      documentationUrl: 'https://www.plivo.com/docs/sms/api/',
      credentialsSchema: [
        { key: 'authId', label: 'Auth ID', type: 'string', required: true, encrypted: true, sensitive: true },
        { key: 'authToken', label: 'Auth Token', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'fromNumber', label: 'From Number', type: 'string', required: true, encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['sms', 'bulk', 'delivery_reports', 'number_pooling'],
        supportedRegions: ['global'],
      },
      metadata: {
        version: '1.0',
        rateLimits: { requestsPerSecond: 50 },
      },
    });

    this.registerDefinition({
      type: 'sms' as const,
      subType: SmsProviderSubType.TELNYX,
      name: 'telnyx',
      displayName: 'Telnyx',
      description: 'Telnyx SMS/MMS API',
      icon: 'telnyx',
      documentationUrl: 'https://developers.telnyx.com/docs/v2/messaging/overview',
      credentialsSchema: [
        { key: 'apiKey', label: 'API Key', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'fromNumber', label: 'From Number', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'messagingProfileId', label: 'Messaging Profile ID', type: 'string', required: false, encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['sms', 'mms', 'bulk', 'delivery_receipts', 'toll_free', 'short_codes'],
        supportedRegions: ['US', 'CA'],
      },
      metadata: {
        version: '1.0',
        rateLimits: { requestsPerSecond: 100 },
      },
    });
  }

  registerDefinition(definition: ProviderDefinition): void {
    this.definitions.set(definition.subType as SmsProviderSubType, definition);
  }

  getDefinition(subType: SmsProviderSubType): ProviderDefinition | undefined {
    return this.definitions.get(subType);
  }

  getAllDefinitions(): ProviderDefinition[] {
    return Array.from(this.definitions.values());
  }

  registerProvider(id: string, provider: BaseSmsProvider): void {
    this.providers.set(id, provider);
    this.logger.log(`Registered SMS provider: ${id}`);
  }

  getProvider(id: string): BaseSmsProvider | undefined {
    return this.providers.get(id);
  }

  getAllProviders(): BaseSmsProvider[] {
    return Array.from(this.providers.values());
  }

  removeProvider(id: string): boolean {
    return this.providers.delete(id);
  }

  async createProvider(
    subType: SmsProviderSubType,
    credentials: ProviderCredentials,
    config?: Record<string, any>
  ): Promise<SmsProvider> {
    const definition = this.definitions.get(subType);
    if (!definition) {
      throw new Error(`SMS provider type ${subType} not registered`);
    }
    return this.createProviderInstance(subType, credentials, config);
  }

  private async createProviderInstance(
    subType: SmsProviderSubType,
    credentials: ProviderCredentials,
    config?: Record<string, any>
  ): Promise<SmsProvider> {
    const definition = this.definitions.get(subType);
    return {
      id: `${subType}-${Date.now()}`,
      type: 'sms',
      subType,
      displayName: definition?.displayName || subType,
      initialize: async () => {},
      test: async () => ({ success: true, testedAt: new Date() }),
      healthCheck: async () => ({ healthy: true, lastCheck: new Date() }),
      getMetadata: () => definition?.metadata || { version: '1.0', rateLimits: { requestsPerSecond: 10 } },
      shutdown: async () => {},
      validateCredentials: () => ({ valid: true, errors: [] }),
      send: async () => ({ success: true, messageId: 'mock' }),
      sendBulk: async () => [{ success: true, messageId: 'mock' }],
      sendTemplate: async () => ({ success: true, messageId: 'mock' }),
      createTemplate: async (t) => t,
      updateTemplate: async (id, t) => ({ ...t, id: id || '', name: t.name || '', body: t.body || '', variables: t.variables || [] }),
      deleteTemplate: async () => {},
      getTemplate: async () => null,
      listTemplates: async () => [],
      getStatus: async () => ({ messageId: 'mock', status: 'delivered', updatedAt: new Date() }),
      getStats: async () => ({ sent: 0, delivered: 0, failed: 0, cost: { amount: 0, currency: 'USD' } }),
    };
  }
}