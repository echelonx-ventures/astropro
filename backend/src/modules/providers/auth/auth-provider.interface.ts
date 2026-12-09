import { ProviderCredentials, ProviderTestResult, ProviderHealthCheck, ProviderMetadata } from '../interfaces/provider.interface';
import { AuthProviderSubType } from '../enums/provider.enums';

export interface AuthProviderConfig {
  subType: AuthProviderSubType;
  authorizationUrl?: string;
  tokenUrl?: string;
  userInfoUrl?: string;
  scopes?: string[];
  pkce?: boolean;
  stateParameter?: boolean;
  customParameters?: Record<string, string>;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken?: string;
  idToken?: string;
  expiresIn?: number;
  tokenType?: string;
  scope?: string;
}

export interface AuthUserProfile {
  id: string;
  email: string;
  name?: string;
  firstName?: string;
  lastName?: string;
  picture?: string;
  emailVerified?: boolean;
  locale?: string;
  raw?: Record<string, any>;
}

export interface AuthProvider extends BaseAuthProvider {
  readonly subType: AuthProviderSubType;

  /**
   * Get authorization URL for redirect
   */
  getAuthorizationUrl(state: string, redirectUri: string, options?: { scopes?: string[] }): string;

  /**
   * Exchange authorization code for tokens
   */
  exchangeCodeForTokens(code: string, redirectUri: string): Promise<AuthTokens>;

  /**
   * Refresh access token
   */
  refreshTokens(refreshToken: string): Promise<AuthTokens>;

  /**
   * Get user profile from provider
   */
  getUserProfile(accessToken: string): Promise<AuthUserProfile>;

  /**
   * Revoke tokens (logout)
   */
  revokeTokens(tokens: AuthTokens): Promise<void>;

  /**
   * Validate ID token (for OIDC)
   */
  validateIdToken?(idToken: string): Promise<{ valid: boolean; claims?: Record<string, any> }>;
}

export interface BaseAuthProvider {
  readonly id: string;
  readonly type: 'auth';
  readonly displayName: string;

  initialize(credentials: ProviderCredentials, config?: AuthProviderConfig): Promise<void>;
  test(): Promise<ProviderTestResult>;
  healthCheck(): Promise<ProviderHealthCheck>;
  getMetadata(): ProviderMetadata;
  shutdown(): Promise<void>;
  validateCredentials(credentials: ProviderCredentials): { valid: boolean; errors: string[] };
}