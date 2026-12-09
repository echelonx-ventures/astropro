import { ProviderCredentials, ProviderTestResult, ProviderHealthCheck, ProviderMetadata } from '../interfaces/provider.interface';
import { StorageProviderSubType } from '../enums/provider.enums';

export interface UploadOptions {
  key: string;
  contentType: string;
  contentLength: number;
  metadata?: Record<string, string>;
  tags?: Record<string, string>;
  acl?: 'private' | 'public-read' | 'authenticated-read';
  encryption?: 'AES256' | 'aws:kms' | 'none';
  storageClass?: 'STANDARD' | 'INTELLIGENT_TIERING' | 'GLACIER' | 'DEEP_ARCHIVE';
}

export interface PresignedUrlOptions {
  key: string;
  expiresIn: number;
  contentType?: string;
  acl?: 'private' | 'public-read';
}

export interface UploadResult {
  success: boolean;
  key?: string;
  url?: string;
  etag?: string;
  versionId?: string;
  error?: string;
}

export interface DownloadResult {
  success: boolean;
  stream?: NodeJS.ReadableStream;
  buffer?: Buffer;
  contentType?: string;
  contentLength?: number;
  metadata?: Record<string, string>;
  error?: string;
}

export interface FileInfo {
  key: string;
  size: number;
  lastModified: Date;
  contentType: string;
  etag: string;
  versionId?: string;
  metadata?: Record<string, string>;
  storageClass?: string;
}

export interface ListOptions {
  prefix?: string;
  delimiter?: string;
  maxKeys?: number;
  continuationToken?: string;
}

export interface ListResult {
  files: FileInfo[];
  prefixes: string[];
  nextContinuationToken?: string;
  isTruncated: boolean;
}

export interface CopyOptions {
  sourceKey: string;
  destinationKey: string;
  metadataDirective?: 'COPY' | 'REPLACE';
  metadata?: Record<string, string>;
}

export interface StorageProvider extends BaseStorageProvider {
  readonly subType: StorageProviderSubType;

  /**
   * Get presigned upload URL
   */
  getPresignedUploadUrl(options: PresignedUrlOptions): Promise<{ uploadUrl: string; fields?: Record<string, string> }>;

  /**
   * Get presigned download URL
   */
  getPresignedDownloadUrl(key: string, expiresIn: number): Promise<string>;

  /**
   * Upload file (multipart for large files)
   */
  upload(key: string, data: Buffer | NodeJS.ReadableStream, options: UploadOptions): Promise<UploadResult>;

  /**
   * Download file
   */
  download(key: string): Promise<DownloadResult>;

  /**
   * Delete file
   */
  delete(key: string): Promise<{ success: boolean; error?: string }>;

  /**
   * Delete multiple files
   */
  deleteMultiple(keys: string[]): Promise<{ success: boolean; errors?: string[] }>;

  /**
   * Copy file
   */
  copy(options: CopyOptions): Promise<UploadResult>;

  /**
   * Get file info
   */
  getFileInfo(key: string): Promise<FileInfo | null>;

  /**
   * List files
   */
  listFiles(options: ListOptions): Promise<ListResult>;

  /**
   * Check if file exists
   */
  exists(key: string): Promise<boolean>;

  /**
   * Get storage usage statistics
   */
  getUsageStats(): Promise<StorageUsageStats>;

  /**
   * Create bucket/container if not exists
   */
  ensureBucket(): Promise<void>;

  /**
   * Set lifecycle policy
   */
  setLifecyclePolicy?(rules: LifecycleRule[]): Promise<void>;
}

export interface LifecycleRule {
  id: string;
  status: 'Enabled' | 'Disabled';
  filter?: { prefix?: string; tags?: Record<string, string> };
  transitions?: { days: number; storageClass: string }[];
  expiration?: { days: number };
  noncurrentVersionExpiration?: { days: number };
}

export interface StorageUsageStats {
  totalSize: number;
  totalFiles: number;
  byStorageClass?: Record<string, { size: number; count: number }>;
  lastUpdated: Date;
}

export interface BaseStorageProvider {
  readonly id: string;
  readonly type: 'storage';
  readonly displayName: string;

  initialize(credentials: ProviderCredentials, config?: Record<string, any>): Promise<void>;
  test(): Promise<ProviderTestResult>;
  healthCheck(): Promise<ProviderHealthCheck>;
  getMetadata(): ProviderMetadata;
  shutdown(): Promise<void>;
  validateCredentials(credentials: ProviderCredentials): { valid: boolean; errors: string[] };
}