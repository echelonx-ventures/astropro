import { Injectable, Logger } from '@nestjs/common';
import { AuthProvider, BaseAuthProvider } from './auth-provider.interface';
import { AuthProviderSubType } from '../enums/provider.enums';
import { ProviderCredentials, ProviderDefinition } from '../interfaces/provider.interface';

@Injectable()
export class AuthProviderRegistry {
  private readonly logger = new Logger(AuthProviderRegistry.name);
  private providers = new Map<string, BaseAuthProvider>();
  private definitions = new Map<AuthProviderSubType, ProviderDefinition>();

  constructor() {
    this.registerBuiltInProviders();
  }

  private registerBuiltInProviders(): void {
    this.registerDefinition({
      type: 'auth' as const,
      subType: AuthProviderSubType.OAUTH2,
      name: 'oauth2',
      displayName: 'Generic OAuth2',
      description: 'Generic OAuth2 provider for any OAuth2-compatible service',
      icon: 'oauth2',
      credentialsSchema: [
        { key: 'clientId', label: 'Client ID', type: 'string', required: true, encrypted: true, sensitive: true },
        { key: 'clientSecret', label: 'Client Secret', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'authorizationUrl', label: 'Authorization URL', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'tokenUrl', label: 'Token URL', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'userInfoUrl', label: 'User Info URL', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'scopes', label: 'Scopes (comma-separated)', type: 'string', required: false, encrypted: false, sensitive: false },
        { key: 'pkce', label: 'Use PKCE', type: 'boolean', required: false, encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['authorization_code', 'refresh_token', 'pkce'],
        supportedRegions: ['global'],
      },
      metadata: {
        version: '1.0',
        rateLimits: { requestsPerSecond: 10 },
      },
    });

    this.registerDefinition({
      type: 'auth' as const,
      subType: AuthProviderSubType.OIDC,
      name: 'oidc',
      displayName: 'OpenID Connect',
      description: 'OpenID Connect provider with ID token validation',
      icon: 'oidc',
      credentialsSchema: [
        { key: 'clientId', label: 'Client ID', type: 'string', required: true, encrypted: true, sensitive: true },
        { key: 'clientSecret', label: 'Client Secret', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'issuerUrl', label: 'Issuer URL', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'scopes', label: 'Scopes', type: 'string', required: false, defaultValue: 'openid profile email', encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['authorization_code', 'refresh_token', 'id_token', 'discovery', 'jwks'],
        supportedRegions: ['global'],
      },
      metadata: {
        version: '1.0',
        rateLimits: { requestsPerSecond: 10 },
      },
    });

    this.registerDefinition({
      type: 'auth' as const,
      subType: AuthProviderSubType.GOOGLE,
      name: 'google',
      displayName: 'Google',
      description: 'Google OAuth2 / OpenID Connect',
      icon: 'google',
      documentationUrl: 'https://developers.google.com/identity/protocols/oauth2',
      credentialsSchema: [
        { key: 'clientId', label: 'Client ID', type: 'string', required: true, encrypted: true, sensitive: true },
        { key: 'clientSecret', label: 'Client Secret', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'redirectUri', label: 'Redirect URI', type: 'string', required: true, encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['authorization_code', 'refresh_token', 'id_token', 'incremental_auth'],
        supportedRegions: ['global'],
      },
      metadata: {
        version: '1.0',
        rateLimits: { requestsPerSecond: 100 },
      },
      defaultConfig: {
        authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
        tokenUrl: 'https://oauth2.googleapis.com/token',
        userInfoUrl: 'https://www.googleapis.com/oauth2/v3/userinfo',
        scopes: 'openid profile email',
      },
    });

    this.registerDefinition({
      type: 'auth' as const,
      subType: AuthProviderSubType.GITHUB,
      name: 'github',
      displayName: 'GitHub',
      description: 'GitHub OAuth2',
      icon: 'github',
      documentationUrl: 'https://docs.github.com/en/developers/apps/building-oauth-apps',
      credentialsSchema: [
        { key: 'clientId', label: 'Client ID', type: 'string', required: true, encrypted: true, sensitive: true },
        { key: 'clientSecret', label: 'Client Secret', type: 'password', required: true, encrypted: true, sensitive: true },
      ],
      capabilities: {
        features: ['authorization_code', 'user:email', 'read:org'],
        supportedRegions: ['global'],
      },
      metadata: {
        version: '1.0',
        rateLimits: { requestsPerSecond: 50 },
      },
      defaultConfig: {
        authorizationUrl: 'https://github.com/login/oauth/authorize',
        tokenUrl: 'https://github.com/login/oauth/access_token',
        userInfoUrl: 'https://api.github.com/user',
        scopes: 'read:user user:email',
      },
    });

    this.registerDefinition({
      type: 'auth' as const,
      subType: AuthProviderSubType.MICROSOFT,
      name: 'microsoft',
      displayName: 'Microsoft Entra ID (Azure AD)',
      description: 'Microsoft identity platform',
      icon: 'microsoft',
      documentationUrl: 'https://learn.microsoft.com/en-us/azure/active-directory/develop/',
      credentialsSchema: [
        { key: 'clientId', label: 'Client ID', type: 'string', required: true, encrypted: true, sensitive: true },
        { key: 'clientSecret', label: 'Client Secret', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'tenantId', label: 'Tenant ID', type: 'string', required: true, encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['authorization_code', 'refresh_token', 'id_token', 'conditional_access'],
        supportedRegions: ['global'],
      },
      metadata: {
        version: '1.0',
        rateLimits: { requestsPerSecond: 100 },
      },
      defaultConfig: {
        authorizationUrl: 'https://login.microsoftonline.com/{tenantId}/oauth2/v2.0/authorize',
        tokenUrl: 'https://login.microsoftonline.com/{tenantId}/oauth2/v2.0/token',
        userInfoUrl: 'https://graph.microsoft.com/oidc/userinfo',
        scopes: 'openid profile email',
      },
    });

    this.registerDefinition({
      type: 'auth' as const,
      subType: AuthProviderSubType.SAML,
      name: 'saml',
      displayName: 'SAML 2.0',
      description: 'SAML 2.0 Identity Provider',
      icon: 'saml',
      credentialsSchema: [
        { key: 'entryPoint', label: 'IdP Entry Point (SSO URL)', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'issuer', label: 'SP Entity ID', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'cert', label: 'IdP Public Certificate', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'privateCert', label: 'SP Private Key', type: 'password', required: false, encrypted: true, sensitive: true },
        { key: 'callbackUrl', label: 'Assertion Consumer Service URL', type: 'string', required: true, encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['sso', 'slo', 'attributes', 'encrypted_assertions'],
        supportedRegions: ['global'],
      },
      metadata: {
        version: '1.0',
        rateLimits: { requestsPerSecond: 10 },
      },
    });

    this.registerDefinition({
      type: 'auth' as const,
      subType: AuthProviderSubType.LDAP,
      name: 'ldap',
      displayName: 'LDAP / Active Directory',
      description: 'LDAP authentication with bind authentication',
      icon: 'ldap',
      credentialsSchema: [
        { key: 'url', label: 'LDAP Server URL', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'bindDn', label: 'Bind DN', type: 'string', required: true, encrypted: true, sensitive: true },
        { key: 'bindCredentials', label: 'Bind Password', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'searchBase', label: 'Search Base', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'searchFilter', label: 'Search Filter', type: 'string', required: false, defaultValue: '(uid={{username}})', encrypted: false, sensitive: false },
        { key: 'tls', label: 'Use TLS', type: 'boolean', required: false, defaultValue: true, encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['bind_auth', 'search', 'group_membership', 'tls'],
        supportedRegions: ['global'],
      },
      metadata: {
        version: '1.0',
        rateLimits: { requestsPerSecond: 50 },
      },
    });
  }

  registerDefinition(definition: ProviderDefinition): void {
    this.definitions.set(definition.subType as AuthProviderSubType, definition);
  }

  getDefinition(subType: AuthProviderSubType): ProviderDefinition | undefined {
    return this.definitions.get(subType);
  }

  getAllDefinitions(): ProviderDefinition[] {
    return Array.from(this.definitions.values());
  }

  registerProvider(id: string, provider: BaseAuthProvider): void {
    this.providers.set(id, provider);
    this.logger.log(`Registered auth provider: ${id}`);
  }

  getProvider(id: string): BaseAuthProvider | undefined {
    return this.providers.get(id);
  }

  getAllProviders(): BaseAuthProvider[] {
    return Array.from(this.providers.values());
  }

  removeProvider(id: string): boolean {
    return this.providers.delete(id);
  }

  async createProvider(
    subType: AuthProviderSubType,
    credentials: ProviderCredentials,
    config?: Record<string, any>
  ): Promise<AuthProvider> {
    const definition = this.definitions.get(subType);
    if (!definition) {
      throw new Error(`Auth provider type ${subType} not registered`);
    }

    // In a real implementation, this would instantiate the actual provider class
    // For now, return a placeholder that implements the interface
    return this.createProviderInstance(subType, credentials, config);
  }

  private async createProviderInstance(
    subType: AuthProviderSubType,
    credentials: ProviderCredentials,
    config?: Record<string, any>
  ): Promise<AuthProvider> {
    const definition = this.definitions.get(subType);
    // This would be implemented with actual provider classes
    // For now, return a mock that satisfies the interface
    const provider: AuthProvider = {
      id: `${subType}-${Date.now()}`,
      type: 'auth',
      subType,
      displayName: definition?.displayName || subType,
      initialize: async () => {},
      test: async () => ({ success: true, testedAt: new Date() }),
      healthCheck: async () => ({ healthy: true, lastCheck: new Date() }),
      getMetadata: () => definition?.metadata || { version: '1.0', rateLimits: { requestsPerSecond: 10 } },
      shutdown: async () => {},
      validateCredentials: () => ({ valid: true, errors: [] }),
      getAuthorizationUrl: (state, redirectUri) => `${definition?.defaultConfig?.authorizationUrl || ''}?client_id=${credentials.clientId}&redirect_uri=${redirectUri}&state=${state}&response_type=code&scope=${definition?.defaultConfig?.scopes || ''}`,
      exchangeCodeForTokens: async () => ({ accessToken: 'mock', refreshToken: 'mock', expiresIn: 3600 }),
      refreshTokens: async () => ({ accessToken: 'mock', refreshToken: 'mock', expiresIn: 3600 }),
      getUserProfile: async () => ({ id: 'mock', email: 'mock@example.com', name: 'Mock User' }),
      revokeTokens: async () => {},
    };

    return provider;
  }
}