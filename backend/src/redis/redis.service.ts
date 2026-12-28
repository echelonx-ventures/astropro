import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private client: Redis;
  private readonly subscribers: Redis[] = [];

  constructor(private configService: ConfigService) {}

  async onModuleInit() {
    const url = this.configService.get<string>('redis.url', 'redis://localhost:6379');
    this.client = new Redis(url, {
      maxRetriesPerRequest: 3,
      // Never give up: a restart of Redis must not need a restart of the app.
      retryStrategy: times => Math.min(times * 200, 2000),
    });

    this.client.on('error', err => {
      console.error('Redis connection error:', err);
    });
  }

  async onModuleDestroy() {
    await Promise.all(
      [this.client, ...this.subscribers].map(async client => {
        // While Redis is away, a goodbye would wait until it is back.
        if (client.status === 'ready') await client.quit().catch(() => undefined);
        else client.disconnect();
      }),
    );
  }

  getClient(): Redis {
    return this.client;
  }

  async get(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  async set(key: string, value: string, ttl?: number): Promise<void> {
    if (ttl) {
      await this.client.setex(key, ttl, value);
    } else {
      await this.client.set(key, value);
    }
  }

  async del(key: string): Promise<void> {
    await this.client.del(key);
  }

  async ping(): Promise<string> {
    return this.client.ping();
  }

  async setex(key: string, seconds: number, value: string): Promise<void> {
    await this.client.setex(key, seconds, value);
  }

  /** Adds one and returns the new count; the first call starts the expiry. */
  async increment(key: string, ttlSeconds: number): Promise<number> {
    const results = await this.client.multi().set(key, 0, 'EX', ttlSeconds, 'NX').incr(key).exec();
    return Number(results?.[1]?.[1]);
  }

  /** Reads and deletes in one step, so a one-time value is handed out once. */
  async take(key: string): Promise<string | null> {
    return this.client.getdel(key);
  }

  async expire(key: string, seconds: number): Promise<number> {
    return this.client.expire(key, seconds);
  }

  async ttl(key: string): Promise<number> {
    return this.client.ttl(key);
  }

  async exists(key: string): Promise<number> {
    return this.client.exists(key);
  }

  async hget(key: string, field: string): Promise<string | null> {
    return this.client.hget(key, field);
  }

  async hset(key: string, field: string, value: string): Promise<void> {
    await this.client.hset(key, field, value);
  }

  async hdel(key: string, field: string): Promise<void> {
    await this.client.hdel(key, field);
  }

  async sadd(key: string, ...members: string[]): Promise<void> {
    await this.client.sadd(key, ...members);
  }

  async smembers(key: string): Promise<string[]> {
    return this.client.smembers(key);
  }

  async sismember(key: string, member: string): Promise<number> {
    return this.client.sismember(key, member);
  }

  async publish(channel: string, message: string): Promise<void> {
    await this.client.publish(channel, message);
  }

  async subscribe(channel: string, callback: (message: string) => void): Promise<void> {
    // A connection that listens cannot run other commands. It subscribes again by itself when it reconnects.
    const subscriber = this.client.duplicate({ maxRetriesPerRequest: null });
    this.subscribers.push(subscriber);
    subscriber.on('error', err => console.error('Redis subscriber error:', err.message));
    subscriber.on('message', (_channel, msg) => callback(msg));
    await subscriber.subscribe(channel);
  }
}
