import { registerAs } from '@nestjs/config';

/** What people can upload. The Documents page offers the same (ACCEPT in frontend/src/app/documents/page.tsx). */
const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', // Windows also gives .csv files this type.
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'text/plain',
  'image/jpeg',
  'image/png',
];

export default registerAs('storage', () => ({
  awsAccessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
  awsSecretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
  awsRegion: process.env.AWS_REGION || 'us-east-1',
  awsS3Bucket: process.env.AWS_S3_BUCKET || '',
  awsS3Encryption: process.env.AWS_S3_ENCRYPTION === 'true',
  maxFileSize: parseInt(process.env.DOCUMENTS_MAX_FILE_SIZE || String(50 * 1024 * 1024), 10),
  allowedMimeTypes: (process.env.DOCUMENTS_ALLOWED_MIME_TYPES || ALLOWED_MIME_TYPES.join(','))
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean),
}));

export const documentsConfig = registerAs('documents', () => ({
  /** Local directory for document storage when S3 is not configured. */
  storagePath: process.env.DOCUMENTS_STORAGE_PATH || '',
  /** Key used to encrypt documents at rest (AES-256-GCM). Optional: when
   *  unset, files are stored unencrypted (development only). */
  encryptionKey: process.env.DOCUMENTS_ENCRYPTION_KEY || '',
  /** ClamAV server that checks every upload. Production refuses files without it. */
  scannerHost: process.env.CLAMAV_HOST || '',
  scannerPort: parseInt(process.env.CLAMAV_PORT || '3310', 10),
}));
