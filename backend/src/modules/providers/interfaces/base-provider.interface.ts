import { ProviderCredentials, ProviderTestResult, ProviderHealthCheck, ProviderMetadata } from './provider.interface';

export interface BaseProvider {
  readonly id: string;
  readonly type: string;
  readonly subType: string;
  readonly displayName: string;

  /**
   * Initialize provider with credentials and config
   */
  initialize(credentials: ProviderCredentials, config?: Record<string, any>): Promise<void>;

  /**
   * Test provider connectivity and credentials
   */
  test(): Promise<ProviderTestResult>;

  /**
   * Health check for monitoring
   */
  healthCheck(): Promise<ProviderHealthCheck>;

  /**
   * Get provider metadata
   */
  getMetadata(): ProviderMetadata;

  /**
   * Shutdown/cleanup
   */
  shutdown(): Promise<void>;

  /**
   * Validate credentials format
   */
  validateCredentials(credentials: ProviderCredentials): { valid: boolean; errors: string[] };
}

export interface ProviderConstructor {
  new (id: string, displayName: string): BaseProvider;
}