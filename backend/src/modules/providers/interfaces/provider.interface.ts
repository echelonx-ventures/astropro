import { ProviderType, ProviderStatus } from '../enums/provider.enums';

export interface BaseProviderConfig {
  name: string;
  displayName: string;
  type: ProviderType | 'auth' | 'email' | 'sms' | 'payment' | 'storage' | 'ai' | 'video' | 'monitoring';
  description?: string;
  icon?: string;
  documentationUrl?: string;
}

export interface ProviderCredentials {
  [key: string]: string | number | boolean;
}

export interface ProviderCapabilities {
  features: string[];
  limitations?: string[];
  supportedRegions?: string[];
  supportedCurrencies?: string[];
}

export interface ProviderMetadata {
  version: string;
  lastTested?: Date;
  testResult?: 'success' | 'failed';
  testError?: string;
  healthCheckUrl?: string;
  rateLimits?: {
    requestsPerSecond?: number;
    requestsPerMinute?: number;
    dailyLimit?: number;
  };
}

export interface ProviderDefinition extends BaseProviderConfig {
  subType: string;
  credentialsSchema: CredentialField[];
  capabilities: ProviderCapabilities;
  metadata: ProviderMetadata;
  defaultConfig?: Partial<ProviderCredentials>;
}

export interface CredentialField {
  key: string;
  label: string;
  type: 'string' | 'password' | 'number' | 'boolean' | 'json' | 'select';
  required: boolean;
  description?: string;
  placeholder?: string;
  options?: { value: string; label: string }[];
  validation?: {
    pattern?: string;
    min?: number;
    max?: number;
    customValidator?: string;
  };
  encrypted: boolean;
  sensitive: boolean;
  defaultValue?: string | number | boolean;
}

// Type-specific provider types
export type AuthProviderType = 'auth';
export type EmailProviderType = 'email';
export type SmsProviderType = 'sms';
export type PaymentProviderType = 'payment';
export type StorageProviderType = 'storage';
export type AiProviderType = 'ai';
export type VideoProviderType = 'video';
export type MonitoringProviderType = 'monitoring';

// Base provider interface that all providers extend
export interface BaseProvider<TType extends string = string> {
  readonly id: string;
  readonly type: TType;
  readonly subType: string;
  readonly displayName: string;

  initialize(credentials: ProviderCredentials, config?: Record<string, any>): Promise<void>;
  test(): Promise<ProviderTestResult>;
  healthCheck(): Promise<ProviderHealthCheck>;
  getMetadata(): ProviderMetadata;
  shutdown(): Promise<void>;
  validateCredentials(credentials: ProviderCredentials): { valid: boolean; errors: string[] };
}

// Type-specific provider interfaces
export interface AuthProvider extends BaseProvider<AuthProviderType> {
  readonly subType: string;
}

export interface EmailProvider extends BaseProvider<EmailProviderType> {
  readonly subType: string;
}

export interface SmsProvider extends BaseProvider<SmsProviderType> {
  readonly subType: string;
}

export interface PaymentProvider extends BaseProvider<PaymentProviderType> {
  readonly subType: string;
}

export interface StorageProvider extends BaseProvider<StorageProviderType> {
  readonly subType: string;
}

export interface AiProvider extends BaseProvider<AiProviderType> {
  readonly subType: string;
}

export interface VideoProvider extends BaseProvider<VideoProviderType> {
  readonly subType: string;
}

export interface MonitoringProvider extends BaseProvider<MonitoringProviderType> {
  readonly subType: string;
}

// Union type for all providers
export type AnyProvider =
  | AuthProvider
  | EmailProvider
  | SmsProvider
  | PaymentProvider
  | StorageProvider
  | AiProvider
  | VideoProvider
  | MonitoringProvider;

export interface StoredProvider {
  id: string;
  tenantId?: string;
  definition: ProviderDefinition;
  credentials: ProviderCredentials;
  encryptedCredentials: Record<string, string>;
  status: ProviderStatus;
  isDefault: boolean;
  priority: number;
  config: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
  updatedBy: string;
  type: ProviderType;
  subType: string;
  displayName: string;
}

export interface ProviderTestResult {
  success: boolean;
  latencyMs?: number;
  error?: string;
  details?: Record<string, any>;
  testedAt: Date;
}

export interface ProviderHealthCheck {
  healthy: boolean;
  latencyMs?: number;
  lastCheck: Date;
  details?: Record<string, any>;
}