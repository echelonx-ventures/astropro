import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CryptoService } from '../../common/crypto/crypto.service';
import { ProviderFactory } from './provider.factory';
import { AuthProviderRegistry } from './auth/auth-provider.registry';
import { EmailProviderRegistry } from './email/email-provider.registry';
import { SmsProviderRegistry } from './sms/sms-provider.registry';
import { PaymentProviderRegistry } from './payment/payment-provider.registry';
import { StorageProviderRegistry } from './storage/storage-provider.registry';
import { AiProviderRegistry } from './ai/ai-provider.registry';
import { VideoProviderRegistry } from './video/video-provider.registry';
import { MonitoringProviderRegistry } from './monitoring/monitoring-provider.registry';
import {
  ProviderType,
  ProviderStatus,
  AuthProviderSubType,
  EmailProviderSubType,
  SmsProviderSubType,
  PaymentProviderSubType,
  StorageProviderSubType,
  AiProviderSubType,
  VideoProviderSubType,
  MonitoringProviderSubType,
} from './enums/provider.enums';
import {
  StoredProvider,
  ProviderDefinition,
  ProviderCredentials,
  ProviderTestResult,
  ProviderHealthCheck,
} from './interfaces/provider.interface';
import { Prisma } from '@prisma/client';

@Injectable()
export class ProvidersService {
  private readonly logger = new Logger(ProvidersService.name);

  constructor(
    private prisma: PrismaService,
    private crypto: CryptoService,
    private factory: ProviderFactory,
    private authRegistry: AuthProviderRegistry,
    private emailRegistry: EmailProviderRegistry,
    private smsRegistry: SmsProviderRegistry,
    private paymentRegistry: PaymentProviderRegistry,
    private storageRegistry: StorageProviderRegistry,
    private aiRegistry: AiProviderRegistry,
    private videoRegistry: VideoProviderRegistry,
    private monitoringRegistry: MonitoringProviderRegistry,
  ) {}

  // ==================== PROVIDER DEFINITIONS ====================

  getAllDefinitions(): ProviderDefinition[] {
    return [
      ...this.authRegistry.getAllDefinitions(),
      ...this.emailRegistry.getAllDefinitions(),
      ...this.smsRegistry.getAllDefinitions(),
      ...this.paymentRegistry.getAllDefinitions(),
      ...this.storageRegistry.getAllDefinitions(),
      ...this.aiRegistry.getAllDefinitions(),
      ...this.videoRegistry.getAllDefinitions(),
      ...this.monitoringRegistry.getAllDefinitions(),
    ];
  }

  getDefinitionsByType(type: ProviderType): ProviderDefinition[] {
    switch (type) {
      case ProviderType.AUTH:
        return this.authRegistry.getAllDefinitions();
      case ProviderType.EMAIL:
        return this.emailRegistry.getAllDefinitions();
      case ProviderType.SMS:
        return this.smsRegistry.getAllDefinitions();
      case ProviderType.PAYMENT:
        return this.paymentRegistry.getAllDefinitions();
      case ProviderType.STORAGE:
        return this.storageRegistry.getAllDefinitions();
      case ProviderType.AI:
        return this.aiRegistry.getAllDefinitions();
      case ProviderType.VIDEO:
        return this.videoRegistry.getAllDefinitions();
      case ProviderType.MONITORING:
        return this.monitoringRegistry.getAllDefinitions();
      default:
        return [];
    }
  }

  getDefinition(type: ProviderType, subType: string): ProviderDefinition | undefined {
    switch (type) {
      case ProviderType.AUTH:
        return this.authRegistry.getDefinition(subType as AuthProviderSubType);
      case ProviderType.EMAIL:
        return this.emailRegistry.getDefinition(subType as EmailProviderSubType);
      case ProviderType.SMS:
        return this.smsRegistry.getDefinition(subType as SmsProviderSubType);
      case ProviderType.PAYMENT:
        return this.paymentRegistry.getDefinition(subType as PaymentProviderSubType);
      case ProviderType.STORAGE:
        return this.storageRegistry.getDefinition(subType as StorageProviderSubType);
      case ProviderType.AI:
        return this.aiRegistry.getDefinition(subType as AiProviderSubType);
      case ProviderType.VIDEO:
        return this.videoRegistry.getDefinition(subType as VideoProviderSubType);
      case ProviderType.MONITORING:
        return this.monitoringRegistry.getDefinition(subType as MonitoringProviderSubType);
      default:
        return undefined;
    }
  }

  // ==================== PROVIDER CRUD ====================

  async createProvider(data: {
    tenantId?: string;
    type: ProviderType;
    subType: string;
    name: string;
    displayName: string;
    credentials: ProviderCredentials;
    config?: Record<string, any>;
    isDefault?: boolean;
    priority?: number;
    createdBy: string;
  }): Promise<StoredProvider> {
    const definition = this.getDefinition(data.type, data.subType);
    if (!definition) {
      throw new BadRequestException(`Provider type ${data.type}/${data.subType} not found`);
    }

    // Validate credentials
    const validation = this.validateCredentials(data.type, data.subType, data.credentials);
    if (!validation.valid) {
      throw new BadRequestException(`Invalid credentials: ${validation.errors.join(', ')}`);
    }

    // Encrypt sensitive credentials
    const encryptedCredentials: Record<string, string> = {};
    const sanitizedCredentials: ProviderCredentials = { ...data.credentials };

    for (const field of definition.credentialsSchema) {
      if (field.encrypted && data.credentials[field.key]) {
        const encrypted = this.crypto.encryptObject(data.credentials[field.key]);
        encryptedCredentials[field.key] = JSON.stringify(encrypted);
        // Remove from sanitized version
        delete sanitizedCredentials[field.key];
      }
    }

    // If setting as default, unset other defaults
    if (data.isDefault) {
      await this.unsetDefault(data.type, data.tenantId);
    }

    const provider = await this.prisma.provider.create({
      data: {
        tenantId: data.tenantId,
        type: data.type as any,
        subType: data.subType,
        name: data.name,
        displayName: data.displayName,
        credentials: sanitizedCredentials as Prisma.InputJsonValue,
        encryptedCredentials: encryptedCredentials as Prisma.InputJsonValue,
        status: 'INACTIVE',
        isDefault: data.isDefault || false,
        priority: data.priority || 0,
        config: (data.config || {}) as Prisma.InputJsonValue,
        createdBy: data.createdBy,
        updatedBy: data.createdBy,
      },
    });

    // Initialize provider instance
    await this.factory.initializeProvider(this.mapToStoredProvider(provider));

    return this.mapToStoredProvider(provider);
  }

  async getProvider(id: string): Promise<StoredProvider> {
    const provider = await this.prisma.provider.findUnique({ where: { id } });
    if (!provider) {
      throw new NotFoundException(`Provider ${id} not found`);
    }
    return this.mapToStoredProvider(provider);
  }

  async getProviders(filters?: {
    tenantId?: string;
    type?: ProviderType;
    status?: ProviderStatus;
    isDefault?: boolean;
  }): Promise<StoredProvider[]> {
    const where: any = {};
    if (filters?.tenantId) where.tenantId = filters.tenantId;
    if (filters?.type) where.type = filters.type as any;
    if (filters?.status) where.status = filters.status as any;
    if (filters?.isDefault !== undefined) where.isDefault = filters.isDefault;

    const providers = await this.prisma.provider.findMany({
      where,
      orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
    });

    return providers.map(this.mapToStoredProvider);
  }

  async getDefaultProvider(type: ProviderType, tenantId?: string): Promise<StoredProvider | null> {
    const provider = await this.prisma.provider.findFirst({
      where: {
        type: type as any,
        isDefault: true,
        status: 'ACTIVE',
        tenantId: tenantId || null,
      },
      orderBy: { priority: 'desc' },
    });

    return provider ? this.mapToStoredProvider(provider) : null;
  }

  async updateProvider(
    id: string,
    data: {
      displayName?: string;
      credentials?: ProviderCredentials;
      config?: Record<string, any>;
      status?: ProviderStatus;
      isDefault?: boolean;
      priority?: number;
      updatedBy: string;
    }
  ): Promise<StoredProvider> {
    const existing = await this.prisma.provider.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Provider ${id} not found`);
    }

    const definition = this.getDefinition(existing.type as ProviderType, existing.subType);
    if (!definition) {
      throw new BadRequestException(`Provider definition not found`);
    }

    // Handle credential updates
    let encryptedCredentials: Record<string, string> = { ...(existing.encryptedCredentials as Record<string, string> || {}) };
    let sanitizedCredentials: ProviderCredentials = { ...(existing.credentials as ProviderCredentials || {}) };

    if (data.credentials) {
      for (const field of definition.credentialsSchema) {
        if (field.encrypted && data.credentials[field.key]) {
          const encrypted = this.crypto.encryptObject(data.credentials[field.key]);
          encryptedCredentials[field.key] = JSON.stringify(encrypted);
          delete sanitizedCredentials[field.key];
        } else if (!field.encrypted && data.credentials[field.key] !== undefined) {
          sanitizedCredentials[field.key] = data.credentials[field.key];
        }
      }
    }

    // If setting as default, unset other defaults
    if (data.isDefault && !existing.isDefault) {
      await this.unsetDefault(existing.type as ProviderType, existing.tenantId ?? undefined);
    }

    const provider = await this.prisma.provider.update({
      where: { id },
      data: {
        displayName: data.displayName,
        credentials: sanitizedCredentials as Prisma.InputJsonValue,
        encryptedCredentials: encryptedCredentials as Prisma.InputJsonValue,
        config: data.config ? { ...((existing.config as Record<string, any>) || {}), ...data.config } : existing.config as Prisma.InputJsonValue,
        status: data.status as any,
        isDefault: data.isDefault,
        priority: data.priority,
        updatedBy: data.updatedBy,
      },
    });

    // Re-initialize if credentials changed
    if (data.credentials || data.status === ProviderStatus.ACTIVE) {
      await this.factory.initializeProvider(this.mapToStoredProvider(provider));
    }

    return this.mapToStoredProvider(provider);
  }

  async deleteProvider(id: string, deletedBy: string): Promise<void> {
    const provider = await this.prisma.provider.findUnique({ where: { id } });
    if (!provider) {
      throw new NotFoundException(`Provider ${id} not found`);
    }

    // Shutdown provider instance
    await this.factory.shutdownProvider(id);

    // Soft delete
    await this.prisma.provider.update({
      where: { id },
      data: {
        status: 'DEPRECATED' as any,
        updatedBy: deletedBy,
      },
    });
  }

  async hardDeleteProvider(id: string): Promise<void> {
    await this.factory.shutdownProvider(id);
    await this.prisma.provider.delete({ where: { id } });
  }

  // ==================== PROVIDER TESTING ====================

  async testProvider(id: string): Promise<ProviderTestResult> {
    const provider = await this.getProviderInstance(id);
    if (!provider) {
      throw new NotFoundException(`Provider ${id} not found`);
    }

    const result = await provider.test();

    // Update last tested in database
    await this.prisma.provider.update({
      where: { id },
      data: {
        metadata: {
          lastTested: new Date(),
          testResult: result.success ? 'success' : 'failed',
          testError: result.error,
        },
      },
    });

    return result;
  }

  async testProviderCredentials(
    type: ProviderType,
    subType: string,
    credentials: ProviderCredentials
  ): Promise<ProviderTestResult> {
    const definition = this.getDefinition(type, subType);
    if (!definition) {
      throw new BadRequestException(`Provider type ${type}/${subType} not found`);
    }

    // Create temporary provider instance for testing
    const provider = await this.factory.createTemporaryProvider(type, subType, credentials);
    return provider.test();
  }

  // ==================== PROVIDER HEALTH ====================

  async healthCheck(id: string): Promise<ProviderHealthCheck> {
    const provider = await this.getProviderInstance(id);
    if (!provider) {
      return { healthy: false, lastCheck: new Date(), details: { error: 'Provider not found' } };
    }

    return provider.healthCheck();
  }

  async healthCheckAll(tenantId?: string): Promise<Record<string, ProviderHealthCheck>> {
    const providers = await this.getProviders({ tenantId, status: ProviderStatus.ACTIVE });
    const results: Record<string, ProviderHealthCheck> = {};

    for (const provider of providers) {
      results[provider.id] = await this.healthCheck(provider.id);
    }

    return results;
  }

  // ==================== PROVIDER INSTANCE MANAGEMENT ====================

  async getProviderInstance(id: string) {
    return this.factory.getProvider(id);
  }

  async initializeProvider(id: string): Promise<void> {
    const provider = await this.prisma.provider.findUnique({ where: { id } });
    if (!provider) {
      throw new NotFoundException(`Provider ${id} not found`);
    }
    await this.factory.initializeProvider(this.mapToStoredProvider(provider));
  }

  async shutdownProvider(id: string): Promise<void> {
    await this.factory.shutdownProvider(id);
  }

  // ==================== DECISION HELPERS ====================

  async selectBestProvider(
    type: ProviderType,
    criteria: {
      tenantId?: string;
      region?: string;
      currency?: string;
      features?: string[];
    }
  ): Promise<StoredProvider | null> {
    const providers = await this.getProviders({
      tenantId: criteria.tenantId,
      type,
      status: ProviderStatus.ACTIVE,
    });

    if (providers.length === 0) return null;

    // Filter by capabilities
    let candidates = providers.filter(p => {
      const definition = this.getDefinition(p.type, p.subType);
      if (!definition) return false;

      // Check region
      if (criteria.region && definition.capabilities.supportedRegions?.length) {
        if (!definition.capabilities.supportedRegions.includes('global') &&
            !definition.capabilities.supportedRegions.includes(criteria.region)) {
          return false;
        }
      }

      // Check currency (for payments)
      if (criteria.currency && definition.capabilities.supportedCurrencies?.length) {
        if (!definition.capabilities.supportedCurrencies.includes(criteria.currency)) {
          return false;
        }
      }

      // Check features
      if (criteria.features?.length) {
        if (!criteria.features.every(f => definition.capabilities.features.includes(f))) {
          return false;
        }
      }

      return true;
    });

    if (candidates.length === 0) return null;

    // Sort by priority, then by default
    candidates.sort((a, b) => {
      if (a.isDefault && !b.isDefault) return -1;
      if (!a.isDefault && b.isDefault) return 1;
      return b.priority - a.priority;
    });

    return candidates[0];
  }

  // ==================== PRIVATE HELPERS ====================

  private async unsetDefault(type: ProviderType, tenantId?: string): Promise<void> {
    await this.prisma.provider.updateMany({
      where: {
        type: type as any,
        isDefault: true,
        tenantId: tenantId || null,
      },
      data: { isDefault: false },
    });
  }

  private validateCredentials(
    type: ProviderType,
    subType: string,
    credentials: ProviderCredentials
  ): { valid: boolean; errors: string[] } {
    const definition = this.getDefinition(type, subType);
    if (!definition) {
      return { valid: false, errors: ['Provider definition not found'] };
    }

    const errors: string[] = [];

    for (const field of definition.credentialsSchema) {
      if (field.required && !credentials[field.key]) {
        errors.push(`${field.label} is required`);
      }

      if (credentials[field.key] && field.validation) {
        const value = credentials[field.key];
        if (field.validation.pattern && typeof value === 'string') {
          const regex = new RegExp(field.validation.pattern);
          if (!regex.test(value)) {
            errors.push(`${field.label} format is invalid`);
          }
        }
        if (field.validation.min !== undefined && typeof value === 'number') {
          if (value < field.validation.min) {
            errors.push(`${field.label} must be at least ${field.validation.min}`);
          }
        }
        if (field.validation.max !== undefined && typeof value === 'number') {
          if (value > field.validation.max) {
            errors.push(`${field.label} must be at most ${field.validation.max}`);
          }
        }
      }
    }

    return { valid: errors.length === 0, errors };
  }

  private mapToStoredProvider(provider: any): StoredProvider {
    // Decrypt credentials for response (only non-sensitive fields)
    const decryptedCredentials: Record<string, any> = { ...provider.credentials };

    for (const [key, encrypted] of Object.entries(provider.encryptedCredentials || {})) {
      try {
        const parsed = JSON.parse(encrypted as string);
        decryptedCredentials[key] = this.crypto.decrypt(parsed);
      } catch {
        decryptedCredentials[key] = '[encrypted]';
      }
    }

    return {
      id: provider.id,
      tenantId: provider.tenantId,
      definition: this.getDefinition(provider.type as ProviderType, provider.subType)!,
      credentials: decryptedCredentials,
      encryptedCredentials: provider.encryptedCredentials,
      status: provider.status,
      isDefault: provider.isDefault,
      priority: provider.priority,
      config: provider.config,
      createdAt: provider.createdAt,
      updatedAt: provider.updatedAt,
      createdBy: provider.createdBy,
      updatedBy: provider.updatedBy,
      type: provider.type as ProviderType,
      subType: provider.subType,
      displayName: provider.displayName,
    };
  }
}