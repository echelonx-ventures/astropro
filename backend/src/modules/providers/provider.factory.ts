import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { CryptoService } from '../../common/crypto/crypto.service';
import { AuthProviderRegistry } from './auth/auth-provider.registry';
import { EmailProviderRegistry } from './email/email-provider.registry';
import { SmsProviderRegistry } from './sms/sms-provider.registry';
import { PaymentProviderRegistry } from './payment/payment-provider.registry';
import { StorageProviderRegistry } from './storage/storage-provider.registry';
import { AiProviderRegistry } from './ai/ai-provider.registry';
import { VideoProviderRegistry } from './video/video-provider.registry';
import { MonitoringProviderRegistry } from './monitoring/monitoring-provider.registry';
import { ProviderType, ProviderStatus } from './enums/provider.enums';
import {
  StoredProvider,
  BaseProvider,
  AnyProvider,
  ProviderCredentials,
} from './interfaces/provider.interface';

@Injectable()
export class ProviderFactory implements OnModuleDestroy {
  private readonly logger = new Logger(ProviderFactory.name);
  private instances = new Map<string, AnyProvider>();

  constructor(
    private crypto: CryptoService,
    private authRegistry: AuthProviderRegistry,
    private emailRegistry: EmailProviderRegistry,
    private smsRegistry: SmsProviderRegistry,
    private paymentRegistry: PaymentProviderRegistry,
    private storageRegistry: StorageProviderRegistry,
    private aiRegistry: AiProviderRegistry,
    private videoRegistry: VideoProviderRegistry,
    private monitoringRegistry: MonitoringProviderRegistry,
  ) {}

  // ==================== INITIALIZATION ====================

  async initializeProvider(storedProvider: StoredProvider): Promise<AnyProvider> {
    const decryptedCredentials = this.decryptCredentials(storedProvider);

    let provider: AnyProvider;

    switch (storedProvider.type) {
      case ProviderType.AUTH:
        provider = await this.authRegistry.createProvider(
          storedProvider.subType as any,
          decryptedCredentials,
          storedProvider.config
        );
        break;
      case ProviderType.EMAIL:
        provider = await this.emailRegistry.createProvider(
          storedProvider.subType as any,
          decryptedCredentials,
          storedProvider.config
        );
        break;
      case ProviderType.SMS:
        provider = await this.smsRegistry.createProvider(
          storedProvider.subType as any,
          decryptedCredentials,
          storedProvider.config
        );
        break;
      case ProviderType.PAYMENT:
        provider = await this.paymentRegistry.createProvider(
          storedProvider.subType as any,
          decryptedCredentials,
          storedProvider.config
        );
        break;
      case ProviderType.STORAGE:
        provider = await this.storageRegistry.createProvider(
          storedProvider.subType as any,
          decryptedCredentials,
          storedProvider.config
        );
        break;
      case ProviderType.AI:
        provider = await this.aiRegistry.createProvider(
          storedProvider.subType as any,
          decryptedCredentials,
          storedProvider.config
        );
        break;
      case ProviderType.VIDEO:
        provider = await this.videoRegistry.createProvider(
          storedProvider.subType as any,
          decryptedCredentials,
          storedProvider.config
        );
        break;
      case ProviderType.MONITORING:
        provider = await this.monitoringRegistry.createProvider(
          storedProvider.subType as any,
          decryptedCredentials,
          storedProvider.config
        );
        break;
      default:
        throw new Error(`Unknown provider type: ${storedProvider.type}`);
    }

    // Initialize the provider
    await provider.initialize(decryptedCredentials, storedProvider.config);

    // Store instance
    this.instances.set(storedProvider.id, provider);

    this.logger.log(`Initialized provider: ${storedProvider.id} (${storedProvider.type}/${storedProvider.subType})`);

    return provider;
  }

  async createTemporaryProvider(
    type: ProviderType,
    subType: string,
    credentials: ProviderCredentials
  ): Promise<AnyProvider> {
    let provider: AnyProvider;

    switch (type) {
      case ProviderType.AUTH:
        provider = await this.authRegistry.createProvider(subType as any, credentials, {});
        break;
      case ProviderType.EMAIL:
        provider = await this.emailRegistry.createProvider(subType as any, credentials, {});
        break;
      case ProviderType.SMS:
        provider = await this.smsRegistry.createProvider(subType as any, credentials, {});
        break;
      case ProviderType.PAYMENT:
        provider = await this.paymentRegistry.createProvider(subType as any, credentials, {});
        break;
      case ProviderType.STORAGE:
        provider = await this.storageRegistry.createProvider(subType as any, credentials, {});
        break;
      case ProviderType.AI:
        provider = await this.aiRegistry.createProvider(subType as any, credentials, {});
        break;
      case ProviderType.VIDEO:
        provider = await this.videoRegistry.createProvider(subType as any, credentials, {});
        break;
      case ProviderType.MONITORING:
        provider = await this.monitoringRegistry.createProvider(subType as any, credentials, {});
        break;
      default:
        throw new Error(`Unknown provider type: ${type}`);
    }

    await provider.initialize(credentials, {});
    return provider;
  }

  // ==================== INSTANCE MANAGEMENT ====================

  getProvider(id: string): BaseProvider | undefined {
    return this.instances.get(id);
  }

  getProviderByType(type: ProviderType, subType?: string): BaseProvider[] {
    const results: BaseProvider[] = [];

    for (const [id, provider] of this.instances.entries()) {
      if (provider.type === type && (!subType || provider.subType === subType)) {
        results.push(provider);
      }
    }

    return results;
  }

  getAllProviders(): BaseProvider[] {
    return Array.from(this.instances.values());
  }

  async shutdownProvider(id: string): Promise<void> {
    const provider = this.instances.get(id);
    if (provider) {
      try {
        await provider.shutdown();
        this.logger.log(`Shutdown provider: ${id}`);
      } catch (error) {
        this.logger.error(`Error shutting down provider ${id}:`, error);
      } finally {
        this.instances.delete(id);
      }
    }
  }

  async shutdownAll(): Promise<void> {
    for (const [id, provider] of this.instances.entries()) {
      try {
        await provider.shutdown();
        this.logger.log(`Shutdown provider: ${id}`);
      } catch (error) {
        this.logger.error(`Error shutting down provider ${id}:`, error);
      }
    }
    this.instances.clear();
  }

  // ==================== HELPER METHODS ====================

  private decryptCredentials(storedProvider: StoredProvider): ProviderCredentials {
    const decrypted: ProviderCredentials = { ...(storedProvider.credentials || {}) };

    for (const [key, encrypted] of Object.entries(storedProvider.encryptedCredentials || {})) {
      try {
        const parsed = JSON.parse(encrypted);
        decrypted[key] = this.crypto.decrypt(parsed);
      } catch (error) {
        this.logger.warn(`Failed to decrypt credential ${key} for provider ${storedProvider.id}:`, error);
        decrypted[key] = '[DECRYPTION_FAILED]';
      }
    }

    return decrypted;
  }

  // ==================== LIFECYCLE ====================

  async onModuleDestroy(): Promise<void> {
    await this.shutdownAll();
  }
}