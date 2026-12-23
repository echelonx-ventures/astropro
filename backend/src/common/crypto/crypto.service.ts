import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { secretFromEnv } from '../../config/production-secret';

export interface EncryptedData {
  iv: string;
  tag: string;
  data: string;
}

@Injectable()
export class CryptoService {
  private readonly logger = new Logger(CryptoService.name);
  private readonly algorithm = 'aes-256-gcm';
  private readonly keyLength = 32;
  private readonly ivLength = 12;
  private readonly tagLength = 16;
  private readonly masterKey: Buffer;

  constructor(private configService: ConfigService) {
    const secret = this.configService.get<string>('CRYPTO_MASTER_KEY');
    if (!secret) {
      throw new Error('CRYPTO_MASTER_KEY must be set in environment');
    }
    secretFromEnv('CRYPTO_MASTER_KEY', ''); // Refuses the example value in production.
    this.masterKey = crypto.scryptSync(secret, 'astropro-salt', this.keyLength);
  }

  /**
   * Encrypt sensitive configuration data
   */
  encrypt(plaintext: string): EncryptedData {
    try {
      const iv = crypto.randomBytes(this.ivLength);
      const cipher = crypto.createCipheriv(this.algorithm, this.masterKey, iv);

      const encrypted = Buffer.concat([
        cipher.update(plaintext, 'utf8'),
        cipher.final(),
      ]);

      const tag = cipher.getAuthTag();

      return {
        iv: iv.toString('base64'),
        tag: tag.toString('base64'),
        data: encrypted.toString('base64'),
      };
    } catch (error) {
      this.logger.error('Encryption failed', error);
      throw new Error('Failed to encrypt data');
    }
  }

  /**
   * Decrypt sensitive configuration data
   */
  decrypt(encryptedData: EncryptedData): string {
    try {
      const iv = Buffer.from(encryptedData.iv, 'base64');
      const tag = Buffer.from(encryptedData.tag, 'base64');
      const data = Buffer.from(encryptedData.data, 'base64');

      const decipher = crypto.createDecipheriv(this.algorithm, this.masterKey, iv);
      decipher.setAuthTag(tag);

      const decrypted = Buffer.concat([
        decipher.update(data),
        decipher.final(),
      ]);

      return decrypted.toString('utf8');
    } catch (error) {
      this.logger.error('Decryption failed', error);
      throw new Error('Failed to decrypt data - possible tampering or key mismatch');
    }
  }

  /**
   * Encrypt an object (serializes to JSON first)
   */
  encryptObject<T>(obj: T): EncryptedData {
    return this.encrypt(JSON.stringify(obj));
  }

  /**
   * Decrypt to an object
   */
  decryptObject<T>(encryptedData: EncryptedData): T {
    return JSON.parse(this.decrypt(encryptedData));
  }

  /**
   * Generate a secure random key
   */
  generateKey(length = 32): string {
    return crypto.randomBytes(length).toString('base64');
  }

  /**
   * Hash a value (for verification without storing plaintext)
   */
  hash(value: string): string {
    return crypto.createHash('sha256').update(value).digest('hex');
  }

  /**
   * Verify a hash
   */
  verifyHash(value: string, hash: string): boolean {
    const valueHash = this.hash(value);
    // Use timing-safe comparison to prevent timing attacks
    if (valueHash.length !== hash.length) return false;
    return crypto.timingSafeEqual(Buffer.from(valueHash), Buffer.from(hash));
  }
}