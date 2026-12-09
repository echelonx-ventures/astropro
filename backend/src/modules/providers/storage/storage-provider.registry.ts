import { Injectable, Logger } from '@nestjs/common';
import { StorageProvider, BaseStorageProvider } from './storage-provider.interface';
import { StorageProviderSubType } from '../enums/provider.enums';
import { ProviderCredentials, ProviderDefinition } from '../interfaces/provider.interface';

@Injectable()
export class StorageProviderRegistry {
  private readonly logger = new Logger(StorageProviderRegistry.name);
  private providers = new Map<string, BaseStorageProvider>();
  private definitions = new Map<StorageProviderSubType, ProviderDefinition>();

  constructor() {
    this.registerBuiltInProviders();
  }

  private registerBuiltInProviders(): void {
    this.registerDefinition({
      type: 'storage' as const,
      subType: StorageProviderSubType.S3,
      name: 's3',
      displayName: 'Amazon S3',
      description: 'Amazon Simple Storage Service',
      icon: 'aws',
      documentationUrl: 'https://docs.aws.amazon.com/AmazonS3/latest/API/Welcome.html',
      credentialsSchema: [
        { key: 'accessKeyId', label: 'Access Key ID', type: 'string', required: true, encrypted: true, sensitive: true },
        { key: 'secretAccessKey', label: 'Secret Access Key', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'region', label: 'Region', type: 'select', required: true, options: [
          { value: 'us-east-1', label: 'US East (N. Virginia)' },
          { value: 'us-west-1', label: 'US West (N. California)' },
          { value: 'us-west-2', label: 'US West (Oregon)' },
          { value: 'eu-west-1', label: 'EU (Ireland)' },
          { value: 'eu-central-1', label: 'EU (Frankfurt)' },
          { value: 'ap-south-1', label: 'Asia Pacific (Mumbai)' },
          { value: 'ap-southeast-1', label: 'Asia Pacific (Singapore)' },
          { value: 'ap-northeast-1', label: 'Asia Pacific (Tokyo)' },
        ], encrypted: false, sensitive: false },
        { key: 'bucket', label: 'Bucket Name', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'endpoint', label: 'Custom Endpoint (for S3-compatible)', type: 'string', required: false, encrypted: false, sensitive: false },
        { key: 'forcePathStyle', label: 'Force Path Style', type: 'boolean', required: false, defaultValue: false, encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['presigned_urls', 'multipart_upload', 'versioning', 'lifecycle', 'encryption', 'cors', 'access_logging', 'replication', 'event_notifications'],
        supportedRegions: ['global'],
      },
      metadata: {
        version: '2006-03-01',
        rateLimits: { requestsPerSecond: 3500 },
      },
    });

    this.registerDefinition({
      type: 'storage' as const,
      subType: StorageProviderSubType.GCS,
      name: 'gcs',
      displayName: 'Google Cloud Storage',
      description: 'Google Cloud Storage',
      icon: 'google-cloud',
      documentationUrl: 'https://cloud.google.com/storage/docs/apis',
      credentialsSchema: [
        { key: 'projectId', label: 'Project ID', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'clientEmail', label: 'Service Account Email', type: 'string', required: true, encrypted: true, sensitive: true },
        { key: 'privateKey', label: 'Private Key', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'bucket', label: 'Bucket Name', type: 'string', required: true, encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['signed_urls', 'resumable_uploads', 'versioning', 'lifecycle', 'encryption', 'cors', 'pubsub_notifications'],
        supportedRegions: ['global'],
      },
      metadata: {
        version: 'v1',
        rateLimits: { requestsPerSecond: 1000 },
      },
    });

    this.registerDefinition({
      type: 'storage' as const,
      subType: StorageProviderSubType.AZURE_BLOB,
      name: 'azure-blob',
      displayName: 'Azure Blob Storage',
      description: 'Microsoft Azure Blob Storage',
      icon: 'azure',
      documentationUrl: 'https://docs.microsoft.com/en-us/azure/storage/blobs/',
      credentialsSchema: [
        { key: 'accountName', label: 'Account Name', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'accountKey', label: 'Account Key', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'container', label: 'Container Name', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'endpointSuffix', label: 'Endpoint Suffix', type: 'string', required: false, defaultValue: 'core.windows.net', encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['sas_tokens', 'block_blobs', 'append_blobs', 'page_blobs', 'versioning', 'lifecycle', 'encryption', 'cors', 'event_grid'],
        supportedRegions: ['global'],
      },
      metadata: {
        version: '2020-10-02',
        rateLimits: { requestsPerSecond: 2000 },
      },
    });

    this.registerDefinition({
      type: 'storage' as const,
      subType: StorageProviderSubType.LOCAL,
      name: 'local',
      displayName: 'Local Filesystem',
      description: 'Local file storage (development only)',
      icon: 'local',
      credentialsSchema: [
        { key: 'storagePath', label: 'Storage Path', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'baseUrl', label: 'Base URL for downloads', type: 'string', required: false, encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['basic_upload', 'basic_download', 'local_only'],
        limitations: ['Not suitable for production', 'No redundancy', 'Single server only'],
        supportedRegions: ['local'],
      },
      metadata: {
        version: '1.0',
        rateLimits: { requestsPerSecond: 1000 },
      },
    });

    this.registerDefinition({
      type: 'storage' as const,
      subType: StorageProviderSubType.MINIO,
      name: 'minio',
      displayName: 'MinIO',
      description: 'MinIO S3-compatible object storage',
      icon: 'minio',
      documentationUrl: 'https://docs.min.io/',
      credentialsSchema: [
        { key: 'accessKeyId', label: 'Access Key ID', type: 'string', required: true, encrypted: true, sensitive: true },
        { key: 'secretAccessKey', label: 'Secret Access Key', type: 'password', required: true, encrypted: true, sensitive: true },
        { key: 'endpoint', label: 'Endpoint URL', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'bucket', label: 'Bucket Name', type: 'string', required: true, encrypted: false, sensitive: false },
        { key: 'region', label: 'Region', type: 'string', required: false, defaultValue: 'us-east-1', encrypted: false, sensitive: false },
        { key: 'useSSL', label: 'Use SSL', type: 'boolean', required: false, defaultValue: true, encrypted: false, sensitive: false },
      ],
      capabilities: {
        features: ['presigned_urls', 'multipart_upload', 'versioning', 'lifecycle', 'encryption', 'event_notifications', 's3_compatible'],
        supportedRegions: ['self_hosted'],
      },
      metadata: {
        version: 'RELEASE.2024',
        rateLimits: { requestsPerSecond: 10000 },
      },
    });
  }

  registerDefinition(definition: ProviderDefinition): void {
    this.definitions.set(definition.subType as StorageProviderSubType, definition);
  }

  getDefinition(subType: StorageProviderSubType): ProviderDefinition | undefined {
    return this.definitions.get(subType);
  }

  getAllDefinitions(): ProviderDefinition[] {
    return Array.from(this.definitions.values());
  }

  registerProvider(id: string, provider: BaseStorageProvider): void {
    this.providers.set(id, provider);
    this.logger.log(`Registered storage provider: ${id}`);
  }

  getProvider(id: string): BaseStorageProvider | undefined {
    return this.providers.get(id);
  }

  getAllProviders(): BaseStorageProvider[] {
    return Array.from(this.providers.values());
  }

  removeProvider(id: string): boolean {
    return this.providers.delete(id);
  }

  async createProvider(
    subType: StorageProviderSubType,
    credentials: ProviderCredentials,
    config?: Record<string, any>
  ): Promise<StorageProvider> {
    const definition = this.definitions.get(subType);
    if (!definition) {
      throw new Error(`Storage provider type ${subType} not registered`);
    }
    return this.createProviderInstance(subType, credentials, config);
  }

  private async createProviderInstance(
    subType: StorageProviderSubType,
    credentials: ProviderCredentials,
    config?: Record<string, any>
  ): Promise<StorageProvider> {
    const definition = this.definitions.get(subType);
    return {
      id: `${subType}-${Date.now()}`,
      type: 'storage',
      subType,
      displayName: definition?.displayName || subType,
      initialize: async () => {},
      test: async () => ({ success: true, testedAt: new Date() }),
      healthCheck: async () => ({ healthy: true, lastCheck: new Date() }),
      getMetadata: () => definition?.metadata || { version: '1.0', rateLimits: { requestsPerSecond: 10 } },
      shutdown: async () => {},
      validateCredentials: () => ({ valid: true, errors: [] }),
      getPresignedUploadUrl: async () => ({ uploadUrl: 'mock', fields: {} }),
      getPresignedDownloadUrl: async () => 'mock',
      upload: async () => ({ success: true, key: 'mock' }),
      download: async () => ({ success: true, buffer: Buffer.from('mock') }),
      delete: async () => ({ success: true }),
      deleteMultiple: async () => ({ success: true }),
      copy: async () => ({ success: true, key: 'mock' }),
      getFileInfo: async () => ({ key: 'mock', size: 0, lastModified: new Date(), contentType: 'text/plain', etag: 'mock' }),
      listFiles: async () => ({ files: [], prefixes: [], isTruncated: false }),
      exists: async () => true,
      getUsageStats: async () => ({ totalSize: 0, totalFiles: 0, lastUpdated: new Date() }),
      ensureBucket: async () => {},
    };
  }
}