import { Inject, Injectable, Logger } from '@nestjs/common';
import { CACHE_STORE, CacheStore } from './cache.store';

export interface CachePolicy {
  /** How long a value is served without refreshing. */
  freshMs: number;
  /** Hard expiry: how long a stale value may still be served while refreshing or on errors. */
  staleMs: number;
  /** Spread freshMs by ±20% so popular keys don't all expire together (Section 10.4). */
  jitter?: boolean;
  /** Return false to skip storing a loaded value (e.g. a not-found null). */
  cacheIf?: (value: unknown) => boolean;
}

interface Entry<T> {
  v: T;
  softExp: number;
}

/** Namespaced key per Section 10.2: asap:v1:{context}:{aggregate}:{discriminator}. */
export function cacheKey(...parts: string[]): string {
  return ['asap', 'v1', ...parts].join(':');
}

/**
 * Cache-aside with stale-while-revalidate (Section 10.4). Only for reads that never feed a
 * state-changing decision. Fresh hit → returned. Stale hit → returned at once and refreshed in
 * the background, so a slow or failing provider never blocks a cached read. Miss → loaded.
 * Concurrent loads of one key share a single in-flight promise (single-flight).
 * Fail-open: a store error counts as a miss and never fails the read.
 */
@Injectable()
export class CacheService {
  private readonly logger = new Logger(CacheService.name);
  private readonly inflight = new Map<string, Promise<unknown>>();
  private storeHealthy = true;

  constructor(@Inject(CACHE_STORE) private readonly store: CacheStore) {}

  async getOrLoad<T>(
    key: string,
    policy: CachePolicy,
    loader: () => Promise<T>,
  ): Promise<T> {
    const entry = await this.read<T>(key);
    if (entry && Date.now() < entry.softExp) return entry.v;
    if (entry) {
      this.load(key, policy, loader).catch((err) =>
        this.logger.warn(`Refresh of ${key} failed, serving stale: ${String(err)}`),
      );
      return entry.v;
    }
    return this.load(key, policy, loader);
  }

  private load<T>(
    key: string,
    policy: CachePolicy,
    loader: () => Promise<T>,
  ): Promise<T> {
    const pending = this.inflight.get(key);
    if (pending) return pending as Promise<T>;
    const promise = (async () => {
      try {
        const value = await loader();
        if (!policy.cacheIf || policy.cacheIf(value)) {
          await this.write(key, value, policy);
        }
        return value;
      } finally {
        this.inflight.delete(key);
      }
    })();
    this.inflight.set(key, promise);
    return promise;
  }

  private async read<T>(key: string): Promise<Entry<T> | null> {
    try {
      const raw = await this.store.get(key);
      this.markHealthy();
      return raw ? (JSON.parse(raw) as Entry<T>) : null;
    } catch (err) {
      this.markUnhealthy(err);
      return null;
    }
  }

  private async write<T>(key: string, v: T, policy: CachePolicy): Promise<void> {
    const spread = policy.jitter ? 0.8 + Math.random() * 0.4 : 1;
    const entry: Entry<T> = {
      v,
      softExp: Date.now() + Math.round(policy.freshMs * spread),
    };
    try {
      await this.store.set(key, JSON.stringify(entry), policy.staleMs);
      this.markHealthy();
    } catch (err) {
      this.markUnhealthy(err);
    }
  }

  // Log store outages once per transition instead of on every request.
  private markUnhealthy(err: unknown): void {
    if (this.storeHealthy) {
      this.logger.warn(`Cache store unavailable, bypassing cache: ${String(err)}`);
    }
    this.storeHealthy = false;
  }

  private markHealthy(): void {
    if (!this.storeHealthy) this.logger.log('Cache store recovered');
    this.storeHealthy = true;
  }
}
