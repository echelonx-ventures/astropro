import { ProviderCredentials, ProviderTestResult, ProviderHealthCheck, ProviderMetadata } from '../interfaces/provider.interface';
import { SmsProviderSubType } from '../enums/provider.enums';

export interface SmsMessage {
  to: string | string[];
  from: string;
  body: string;
  mediaUrls?: string[];
  tags?: Record<string, string>;
  metadata?: Record<string, any>;
  scheduledAt?: Date;
}

export interface SmsResult {
  success: boolean;
  messageId?: string;
  error?: string;
  providerResponse?: Record<string, any>;
  segments?: number;
  cost?: { amount: number; currency: string };
}

export interface SmsTemplate {
  id: string;
  name: string;
  body: string;
  variables?: string[];
}

export interface SmsProvider extends BaseSmsProvider {
  readonly subType: SmsProviderSubType;

  /**
   * Send a single SMS
   */
  send(message: SmsMessage): Promise<SmsResult>;

  /**
   * Send bulk SMS
   */
  sendBulk(messages: SmsMessage[]): Promise<SmsResult[]>;

  /**
   * Send templated SMS
   */
  sendTemplate(templateId: string, to: string | string[], variables: Record<string, any>, options?: Partial<SmsMessage>): Promise<SmsResult>;

  /**
   * Manage templates
   */
  createTemplate(template: SmsTemplate): Promise<SmsTemplate>;
  updateTemplate(id: string, template: Partial<SmsTemplate>): Promise<SmsTemplate>;
  deleteTemplate(id: string): Promise<void>;
  getTemplate(id: string): Promise<SmsTemplate | null>;
  listTemplates(): Promise<SmsTemplate[]>;

  /**
   * Get message status
   */
  getStatus(messageId: string): Promise<SmsStatus>;

  /**
   * Get delivery statistics
   */
  getStats?(timeRange: { from: Date; to: Date }): Promise<SmsStats>;

  /**
   * Validate phone number
   */
  validatePhoneNumber?(phoneNumber: string): Promise<PhoneValidation>;
}

export interface SmsStatus {
  messageId: string;
  status: 'queued' | 'sent' | 'delivered' | 'failed' | 'undelivered';
  updatedAt: Date;
  errorCode?: string;
  errorMessage?: string;
}

export interface SmsStats {
  sent: number;
  delivered: number;
  failed: number;
  cost: { amount: number; currency: string };
}

export interface PhoneValidation {
  valid: boolean;
  formatted?: string;
  countryCode?: string;
  carrier?: string;
  lineType?: 'mobile' | 'landline' | 'voip' | 'unknown';
}

export interface BaseSmsProvider {
  readonly id: string;
  readonly type: 'sms';
  readonly displayName: string;

  initialize(credentials: ProviderCredentials, config?: Record<string, any>): Promise<void>;
  test(): Promise<ProviderTestResult>;
  healthCheck(): Promise<ProviderHealthCheck>;
  getMetadata(): ProviderMetadata;
  shutdown(): Promise<void>;
  validateCredentials(credentials: ProviderCredentials): { valid: boolean; errors: string[] };
}