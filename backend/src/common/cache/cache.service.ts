import { currentTenantId } from '../../database/tenant-scope';
import { Injectable, Inject, Logger } from '@nestjs/common';
import { RedisService } from '../../redis/redis.service';
import { ConfigService } from '@nestjs/config';

export interface CacheOptions {
  ttl?: number; // Time to live in seconds
  prefix?: string; // Key prefix
  serializer?: 'json' | 'string'; // Serialization method
}

export interface CacheEntry<T> {
  data: T;
  timestamp: number;
  ttl: number;
}

@Injectable()
export class CacheService {
  private readonly logger = new Logger(CacheService.name);
  private readonly defaultTtl: number;
  private readonly keyPrefix: string;

  constructor(
    private redisService: RedisService,
    private configService: ConfigService,
  ) {
    this.defaultTtl = this.configService.get<number>('CACHE_DEFAULT_TTL', 300); // 5 minutes default
    this.keyPrefix = this.configService.get<string>('CACHE_KEY_PREFIX', 'astropro:cache:');
  }

  /**
   * Generate a prefixed cache key
   */
  private getKey(key: string, prefix?: string): string {
    return `${prefix || this.keyPrefix}${currentTenantId()}:${key}`;
  }

  /**
   * Serialize value for storage
   */
  private serialize<T>(value: T, serializer: 'json' | 'string' = 'json'): string {
    if (serializer === 'string') {
      return String(value);
    }
    return JSON.stringify(value);
  }

  /**
   * Deserialize value from storage
   */
  private deserialize<T>(value: string, serializer: 'json' | 'string' = 'json'): T {
    if (serializer === 'string') {
      return value as unknown as T;
    }
    try {
      return JSON.parse(value);
    } catch {
      return value as unknown as T;
    }
  }

  /**
   * Get value from cache
   */
  async get<T>(key: string, options: CacheOptions = {}): Promise<T | null> {
    const fullKey = this.getKey(key, options.prefix);
    const serializer = options.serializer || 'json';

    try {
      const value = await this.redisService.get(fullKey);
      if (value === null) {
        this.logger.debug(`Cache miss: ${fullKey}`);
        return null;
      }

      this.logger.debug(`Cache hit: ${fullKey}`);
      return this.deserialize<T>(value, serializer);
    } catch (error) {
      this.logger.error(`Cache get error for key ${fullKey}`, error);
      return null;
    }
  }

  /**
   * Set value in cache
   */
  async set<T>(key: string, value: T, options: CacheOptions = {}): Promise<void> {
    const fullKey = this.getKey(key, options.prefix);
    const ttl = options.ttl || this.defaultTtl;
    const serializer = options.serializer || 'json';

    try {
      const serialized = this.serialize(value, serializer);
      await this.redisService.setex(fullKey, ttl, serialized);
      this.logger.debug(`Cache set: ${fullKey} (TTL: ${ttl}s)`);
    } catch (error) {
      this.logger.error(`Cache set error for key ${fullKey}`, error);
    }
  }

  /**
   * Get or set pattern - fetch from cache or compute and store
   */
  async getOrSet<T>(
    key: string,
    factory: () => Promise<T>,
    options: CacheOptions = {},
  ): Promise<T> {
    // Try to get from cache first
    const cached = await this.get<T>(key, options);
    if (cached !== null) {
      return cached;
    }

    // Compute value
    this.logger.debug(`Cache miss, computing: ${key}`);
    const value = await factory();

    // Store in cache
    await this.set(key, value, options);

    return value;
  }

  /**
   * Delete a specific key from cache
   */
  async delete(key: string, options: CacheOptions = {}): Promise<void> {
    const fullKey = this.getKey(key, options.prefix);

    try {
      await this.redisService.del(fullKey);
      this.logger.debug(`Cache deleted: ${fullKey}`);
    } catch (error) {
      this.logger.error(`Cache delete error for key ${fullKey}`, error);
    }
  }

  /**
   * Delete multiple keys by pattern
   */
  async deleteByPattern(pattern: string, options: CacheOptions = {}): Promise<number> {
    const fullPattern = this.getKey(pattern, options.prefix);

    try {
      // Use SCAN to find matching keys (not KEYS which blocks Redis)
      const client = this.redisService.getClient();
      let cursor = '0';
      let deletedCount = 0;

      do {
        const [newCursor, keys] = await client.scan(cursor, 'MATCH', fullPattern, 'COUNT', 100);
        cursor = newCursor;

        if (keys.length > 0) {
          await client.del(...keys);
          deletedCount += keys.length;
        }
      } while (cursor !== '0');

      this.logger.log(`Cache deleted ${deletedCount} keys matching pattern: ${fullPattern}`);
      return deletedCount;
    } catch (error) {
      this.logger.error(`Cache delete by pattern error for ${fullPattern}`, error);
      return 0;
    }
  }

  /**
   * Invalidate cache for a specific entity (e.g., consultant, appointment)
   */
  async invalidateEntity(entity: string, id: string): Promise<void> {
    await this.deleteByPattern(`${entity}:${id}:*`);
    await this.deleteByPattern(`${entity}:list:*`);
    await this.deleteByPattern(`${entity}:search:*`);
  }

  /**
   * Invalidate all cache entries for an entity type
   */
  async invalidateEntityType(entity: string): Promise<void> {
    await this.deleteByPattern(`${entity}:*`);
  }

  /**
   * Check if key exists
   */
  async has(key: string, options: CacheOptions = {}): Promise<boolean> {
    const fullKey = this.getKey(key, options.prefix);
    try {
      const exists = await this.redisService.exists(fullKey);
      return exists === 1;
    } catch {
      return false;
    }
  }

  /**
   * Get TTL for a key
   */
  async getTtl(key: string, options: CacheOptions = {}): Promise<number> {
    const fullKey = this.getKey(key, options.prefix);
    try {
      return await this.redisService.ttl(fullKey);
    } catch {
      return -2; // Key doesn't exist
    }
  }

  /**
   * Extend TTL for a key
   */
  async extendTtl(key: string, additionalTtl: number, options: CacheOptions = {}): Promise<boolean> {
    const fullKey = this.getKey(key, options.prefix);
    try {
      const currentTtl = await this.redisService.ttl(fullKey);
      if (currentTtl > 0) {
        await this.redisService.expire(fullKey, currentTtl + additionalTtl);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  /**
   * Get multiple values at once (mget)
   */
  async mget<T>(keys: string[], options: CacheOptions = {}): Promise<(T | null)[]> {
    if (keys.length === 0) return [];

    const client = this.redisService.getClient();
    const fullKeys = keys.map(k => this.getKey(k, options.prefix));
    const serializer = options.serializer || 'json';

    try {
      const values = await client.mget(...fullKeys);
      return values.map(v => (v === null ? null : this.deserialize<T>(v, serializer)));
    } catch (error) {
      this.logger.error('Cache mget error', error);
      return keys.map(() => null);
    }
  }

  /**
   * Set multiple values at once (mset)
   */
  async mset<T>(entries: Array<{ key: string; value: T }>, options: CacheOptions = {}): Promise<void> {
    if (entries.length === 0) return;

    const client = this.redisService.getClient();
    const ttl = options.ttl || this.defaultTtl;
    const serializer = options.serializer || 'json';

    try {
      const pipeline = client.pipeline();

      for (const entry of entries) {
        const fullKey = this.getKey(entry.key, options.prefix);
        const serialized = this.serialize(entry.value, serializer);
        pipeline.setex(fullKey, ttl, serialized);
      }

      await pipeline.exec();
      this.logger.debug(`Cache mset: ${entries.length} keys (TTL: ${ttl}s)`);
    } catch (error) {
      this.logger.error('Cache mset error', error);
    }
  }

  /**
   * Atomic increment for counters
   */
  async increment(key: string, amount = 1, options: CacheOptions = {}): Promise<number> {
    const fullKey = this.getKey(key, options.prefix);
    try {
      return await this.redisService.getClient().incrby(fullKey, amount);
    } catch (error) {
      this.logger.error(`Cache increment error for key ${fullKey}`, error);
      return 0;
    }
  }

  /**
   * Atomic decrement for counters
   */
  async decrement(key: string, amount = 1, options: CacheOptions = {}): Promise<number> {
    const fullKey = this.getKey(key, options.prefix);
    try {
      return await this.redisService.getClient().decrby(fullKey, amount);
    } catch (error) {
      this.logger.error(`Cache decrement error for key ${fullKey}`, error);
      return 0;
    }
  }

  /**
   * Set with NX (only if not exists) - useful for distributed locks
   */
  async setNx(key: string, value: string, ttl: number): Promise<boolean> {
    const fullKey = this.getKey(key);
    try {
      const result = await this.redisService.getClient().set(fullKey, value, 'EX', ttl, 'NX');
      return result === 'OK';
    } catch (error) {
      this.logger.error(`Cache setNx error for key ${fullKey}`, error);
      return false;
    }
  }

  /**
   * Acquire distributed lock
   */
  async acquireLock(lockName: string, ttl = 30): Promise<boolean> {
    return this.setNx(`lock:${lockName}`, '1', ttl);
  }

  /**
   * Release distributed lock
   */
  async releaseLock(lockName: string): Promise<void> {
    await this.delete(`lock:${lockName}`);
  }

  /**
   * Execute with distributed lock
   */
  async withLock<T>(lockName: string, callback: () => Promise<T>, ttl = 30): Promise<T> {
    const acquired = await this.acquireLock(lockName, ttl);
    if (!acquired) {
      throw new Error(`Could not acquire lock: ${lockName}`);
    }

    try {
      return await callback();
    } finally {
      await this.releaseLock(lockName);
    }
  }

  /**
   * Health check
   */
  async healthCheck(): Promise<{ status: 'healthy' | 'unhealthy'; latency?: number }> {
    try {
      const start = Date.now();
      await this.redisService.ping();
      const latency = Date.now() - start;
      return { status: 'healthy', latency };
    } catch {
      return { status: 'unhealthy' };
    }
  }
}