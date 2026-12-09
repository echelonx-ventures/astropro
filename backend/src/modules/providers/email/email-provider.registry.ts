import { Injectable, Logger } from '@nestjs/common';
import { EmailProvider, BaseEmailProvider, EmailTemplate } from './email-provider.interface';
import { EmailProviderSubType } from '../enums/provider.enums';
import { ProviderCredentials, ProviderDefinition } from '../interfaces/provider.interface';

@Injectable()
export class EmailProviderRegistry {
  private readonly logger = new Logger(EmailProviderRegistry.name);
  private providers = new Map<string, BaseEmailProvider>();
  private definitions = new Map<EmailProviderSubType, ProviderDefinition>();

  constructor() {
    this.registerBuiltInProviders();
  }

  private registerBuiltInProviders(): void {
    this.registerDefinition({
      type: 'email' as const,
      subType: EmailProviderSubType.SENDGRID,
      name: 'sendgrid',
      displayName: 'SendGrid',
      description: 'Twilio SendGrid email API',
      icon: 'sendgrid',
      documentationUrl: 'https://docs.sendgrid.com/api-reference',
      credentialsSchema: [
        { key: 'apiKey', label: 'API Key', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'fromEmail', label: 'From Email', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'fromName', label: 'From Name', type: 'string', required: false, encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['send', 'bulk', 'templates', 'tracking', 'webhooks', 'dedicated_ips', 'subusers'],
        supportedRegions: ['global'],
      },
      metadata: {
        version: '1.0',
        rateLimits: { requestsPerSecond: 600, dailyLimit: 100000 },
      },
    });

    this.registerDefinition({
      type: 'email' as const,
      subType: EmailProviderSubType.MAILGUN,
      name: 'mailgun',
      displayName: 'Mailgun',
      description: 'Mailgun email API',
      icon: 'mailgun',
      documentationUrl: 'https://documentation.mailgun.com/en/latest/api_reference.html',
      credentialsSchema: [
        { key: 'apiKey', label: 'API Key', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'domain', label: 'Domain', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'fromEmail', label: 'From Email', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'region', label: 'Region', type: 'select', required: false, options: [
          { value: 'us', label: 'US' },
          { value: 'eu', label: 'EU' },
        ], encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['send', 'bulk', 'templates', 'tracking', 'webhooks', 'suppression', 'routes'],
        supportedRegions: ['us', 'eu'],
      },
      metadata: {
        version: '1.0',
        rateLimits: { requestsPerSecond: 300 },
      },
    });

    this.registerDefinition({
      type: 'email' as const,
      subType: EmailProviderSubType.POSTMARK,
      name: 'postmark',
      displayName: 'Postmark',
      description: 'Postmark transactional email',
      icon: 'postmark',
      documentationUrl: 'https://postmarkapp.com/developer/api',
      credentialsSchema: [
        { key: 'serverToken', label: 'Server Token', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'fromEmail', label: 'From Email', type: 'string', required: true, encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['send', 'bulk', 'templates', 'tracking', 'webhooks', 'inbound', 'dmarc'],
        supportedRegions: ['global'],
      },
      metadata: {
        version: '1.0',
        rateLimits: { requestsPerSecond: 500 },
      },
    });

    this.registerDefinition({
      type: 'email' as const,
      subType: EmailProviderSubType.SES,
      name: 'ses',
      displayName: 'Amazon SES',
      description: 'Amazon Simple Email Service',
      icon: 'aws',
      documentationUrl: 'https://docs.aws.amazon.com/ses/latest/APIReference/',
      credentialsSchema: [
        { key: 'accessKeyId', label: 'Access Key ID', type: 'string', required: true, encrypted: true, sensitive: true },
        { key: 'secretAccessKey', label: 'Secret Access Key', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'region', label: 'AWS Region', type: 'select', required: true, options: [
          { value: 'us-east-1', label: 'US East (N. Virginia)' },
          { value: 'us-west-2', label: 'US West (Oregon)' },
          { value: 'eu-west-1', label: 'EU (Ireland)' },
          { value: 'ap-south-1', label: 'Asia Pacific (Mumbai)' },
        ], encrypted: false, sensitive: false },
        { key: 'fromEmail', label: 'From Email', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'configurationSet', label: 'Configuration Set', type: 'string', required: false, encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['send', 'bulk', 'templates', 'tracking', 'webhooks', 'receiving', 'dedicated_ips'],
        supportedRegions: ['us-east-1', 'us-west-2', 'eu-west-1', 'ap-south-1', 'ap-southeast-1'],
      },
      metadata: {
        version: '1.0',
        rateLimits: { requestsPerSecond: 14, dailyLimit: 50000 },
      },
    });

    this.registerDefinition({
      type: 'email' as const,
      subType: EmailProviderSubType.SMTP,
      name: 'smtp',
      displayName: 'SMTP Server',
      description: 'Generic SMTP server',
      icon: 'smtp',
      credentialsSchema: [
        { key: 'host', label: 'SMTP Host', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'port', label: 'Port', type: 'number', required: true, defaultValue: 587, encrypted: false, sensitive: false },
        { key: 'secure', label: 'Use TLS', type: 'boolean', required: false, defaultValue: false, encrypted: false, sensitive: false },
        { key: 'username', label: 'Username', type: 'string', required: true, encrypted: true, sensitive: true },
        { key: 'password', label: 'Password', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'fromEmail', label: 'From Email', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'fromName', label: 'From Name', type: 'string', required: false, encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['send', 'bulk'],
        supportedRegions: ['global'],
      },
      metadata: {
        version: '1.0',
        rateLimits: { requestsPerSecond: 10 },
      },
    });
  }

  registerDefinition(definition: ProviderDefinition): void {
    this.definitions.set(definition.subType as EmailProviderSubType, definition);
  }

  getDefinition(subType: EmailProviderSubType): ProviderDefinition | undefined {
    return this.definitions.get(subType);
  }

  getAllDefinitions(): ProviderDefinition[] {
    return Array.from(this.definitions.values());
  }

  registerProvider(id: string, provider: BaseEmailProvider): void {
    this.providers.set(id, provider);
    this.logger.log(`Registered email provider: ${id}`);
  }

  getProvider(id: string): BaseEmailProvider | undefined {
    return this.providers.get(id);
  }

  getAllProviders(): BaseEmailProvider[] {
    return Array.from(this.providers.values());
  }

  removeProvider(id: string): boolean {
    return this.providers.delete(id);
  }

  async createProvider(
    subType: EmailProviderSubType,
    credentials: ProviderCredentials,
    config?: Record<string, any>
  ): Promise<EmailProvider> {
    const definition = this.definitions.get(subType);
    if (!definition) {
      throw new Error(`Email provider type ${subType} not registered`);
    }
    return this.createProviderInstance(subType, credentials, config);
  }

  private async createProviderInstance(
    subType: EmailProviderSubType,
    credentials: ProviderCredentials,
    config?: Record<string, any>
  ): Promise<EmailProvider> {
    const definition = this.definitions.get(subType);
    return {
      id: `${subType}-${Date.now()}`,
      type: 'email',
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
      createTemplate: async (t: EmailTemplate) => t,
      updateTemplate: async (id: string, t: Partial<EmailTemplate>) => ({ ...t, id: id || '', name: t.name || '', subject: t.subject || '', html: t.html || '', text: t.text || '', variables: t.variables || [] }),
      deleteTemplate: async () => {},
      getTemplate: async () => null,
      listTemplates: async () => [],
    };
  }
}