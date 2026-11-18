import { CacheService, cacheKey } from './cache.service';
import { CacheStore } from './cache.store';

class MemoryStore implements CacheStore {
  readonly data = new Map<string, string>();
  failing = false;

  async get(key: string): Promise<string | null> {
    if (this.failing) throw new Error('store down');
    return this.data.get(key) ?? null;
  }

  async set(key: string, value: string): Promise<void> {
    if (this.failing) throw new Error('store down');
    this.data.set(key, value);
  }
}

const POLICY = { freshMs: 1_000, staleMs: 10_000 };
const flush = () => new Promise((r) => setImmediate(r));

describe('CacheService', () => {
  let store: MemoryStore;
  let cache: CacheService;
  let now: number;

  beforeEach(() => {
    store = new MemoryStore();
    cache = new CacheService(store);
    now = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
  });

  afterEach(() => jest.restoreAllMocks());

  it('loads on a miss and serves the next read from cache', async () => {
    const loader = jest.fn().mockResolvedValue('v1');
    expect(await cache.getOrLoad('k', POLICY, loader)).toBe('v1');
    expect(await cache.getOrLoad('k', POLICY, loader)).toBe('v1');
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('serves a stale value immediately and refreshes it in the background', async () => {
    await cache.getOrLoad('k', POLICY, async () => 'old');
    now += 2_000; // past freshMs
    const loader = jest.fn().mockResolvedValue('new');

    expect(await cache.getOrLoad('k', POLICY, loader)).toBe('old');
    await flush();
    expect(loader).toHaveBeenCalledTimes(1);
    expect(await cache.getOrLoad('k', POLICY, loader)).toBe('new');
  });

  it('keeps serving the stale value when the refresh fails', async () => {
    await cache.getOrLoad('k', POLICY, async () => 'old');
    now += 2_000;
    const failing = jest.fn().mockRejectedValue(new Error('provider down'));

    expect(await cache.getOrLoad('k', POLICY, failing)).toBe('old');
    await flush();
    expect(await cache.getOrLoad('k', POLICY, failing)).toBe('old');
  });

  it('rethrows when the loader fails and nothing is cached', async () => {
    await expect(
      cache.getOrLoad('k', POLICY, async () => {
        throw new Error('provider down');
      }),
    ).rejects.toThrow('provider down');
  });

  it('coalesces concurrent misses into one load', async () => {
    let resolve!: (v: string) => void;
    const loader = jest.fn(() => new Promise<string>((r) => (resolve = r)));

    const reads = Array.from({ length: 5 }, () =>
      cache.getOrLoad('k', POLICY, loader),
    );
    await flush();
    resolve('v');

    expect(await Promise.all(reads)).toEqual(['v', 'v', 'v', 'v', 'v']);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('skips storing values rejected by cacheIf', async () => {
    const policy = { ...POLICY, cacheIf: (v: unknown) => v !== null };
    const loader = jest.fn().mockResolvedValue(null);

    await cache.getOrLoad('k', policy, loader);
    await cache.getOrLoad('k', policy, loader);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('falls through to the loader when the store is down', async () => {
    store.failing = true;
    expect(await cache.getOrLoad('k', POLICY, async () => 'v')).toBe('v');
  });

  it('namespaces keys', () => {
    expect(cacheKey('event', 'abc')).toBe('asap:v1:event:abc');
  });
});
