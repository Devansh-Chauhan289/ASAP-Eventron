import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import Redis from 'ioredis';
import { AppConfig } from '../config/config.module';

export const CACHE_STORE = Symbol('CACHE_STORE');

/** Minimal key/value store behind CacheService (Redis in the app, a Map in tests). */
export interface CacheStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlMs: number): Promise<void>;
}

/**
 * Redis-backed cache store (Section 10). Its own connection, separate from BullMQ's, so the
 * cache can move to the dedicated `asap-cache` instance later without touching queues.
 * No offline queue: when Redis is down, commands fail fast and CacheService treats it as a miss.
 */
@Injectable()
export class RedisCacheStore implements CacheStore, OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisCacheStore.name);
  private readonly client: Redis;

  constructor(config: AppConfig) {
    this.client = new Redis({
      host: config.redis.host,
      port: config.redis.port,
      password: config.redis.password,
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    });
    // ioredis reconnects on its own; CacheService reports failed commands, so stay quiet here.
    this.client.on('error', () => undefined);
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.client.connect();
    } catch (err) {
      this.logger.warn(`Cache Redis unavailable at startup: ${String(err)}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    this.client.disconnect();
  }

  get(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  async set(key: string, value: string, ttlMs: number): Promise<void> {
    await this.client.set(key, value, 'PX', ttlMs);
  }
}
