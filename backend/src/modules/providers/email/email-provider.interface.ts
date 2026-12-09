import { ProviderCredentials, ProviderTestResult, ProviderHealthCheck, ProviderMetadata } from '../interfaces/provider.interface';
import { EmailProviderSubType } from '../enums/provider.enums';

export interface EmailMessage {
  to: string | string[];
  from: string;
  fromName?: string;
  subject: string;
  html: string;
  text?: string;
  cc?: string | string[];
  bcc?: string | string[];
  replyTo?: string;
  headers?: Record<string, string>;
  attachments?: EmailAttachment[];
  tags?: Record<string, string>;
  metadata?: Record<string, any>;
}

export interface EmailAttachment {
  filename: string;
  content: Buffer | string;
  contentType?: string;
  disposition?: 'attachment' | 'inline';
  cid?: string;
}

export interface EmailResult {
  success: boolean;
  messageId?: string;
  error?: string;
  providerResponse?: Record<string, any>;
}

export interface EmailTemplate {
  id: string;
  name: string;
  subject: string;
  html: string;
  text?: string;
  variables?: string[];
}

export interface EmailProvider extends BaseEmailProvider {
  readonly subType: EmailProviderSubType;

  /**
   * Send a single email
   */
  send(message: EmailMessage): Promise<EmailResult>;

  /**
   * Send bulk emails
   */
  sendBulk(messages: EmailMessage[]): Promise<EmailResult[]>;

  /**
   * Send templated email
   */
  sendTemplate(templateId: string, to: string | string[], variables: Record<string, any>, options?: Partial<EmailMessage>): Promise<EmailResult>;

  /**
   * Manage templates
   */
  createTemplate(template: EmailTemplate): Promise<EmailTemplate>;
  updateTemplate(id: string, template: Partial<EmailTemplate>): Promise<EmailTemplate>;
  deleteTemplate(id: string): Promise<void>;
  getTemplate(id: string): Promise<EmailTemplate | null>;
  listTemplates(): Promise<EmailTemplate[]>;

  /**
   * Track email events (opens, clicks, bounces)
   */
  trackEvent?(event: EmailEvent): Promise<void>;

  /**
   * Get delivery statistics
   */
  getStats?(timeRange: { from: Date; to: Date }): Promise<EmailStats>;
}

export interface EmailEvent {
  event: 'delivered' | 'opened' | 'clicked' | 'bounced' | 'spam' | 'unsubscribed';
  messageId: string;
  timestamp: Date;
  recipient: string;
  metadata?: Record<string, any>;
}

export interface EmailStats {
  sent: number;
  delivered: number;
  opened: number;
  clicked: number;
  bounced: number;
  spam: number;
  unsubscribed: number;
}

export interface BaseEmailProvider {
  readonly id: string;
  readonly type: 'email';
  readonly displayName: string;

  initialize(credentials: ProviderCredentials, config?: Record<string, any>): Promise<void>;
  test(): Promise<ProviderTestResult>;
  healthCheck(): Promise<ProviderHealthCheck>;
  getMetadata(): ProviderMetadata;
  shutdown(): Promise<void>;
  validateCredentials(credentials: ProviderCredentials): { valid: boolean; errors: string[] };
}