import Redis from 'ioredis';

export interface IKVStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  del(key: string): Promise<void>;
  incrWithTtl(key: string, ttlSeconds: number): Promise<{ count: number; ttlSeconds: number }>;
  ttl(key: string): Promise<number>;
  close(): Promise<void>;
}

interface MemoryEntry {
  value: string;
  expiresAtMs: number;
}

export class MemoryKVStore implements IKVStore {
  private readonly store = new Map<string, MemoryEntry>();

  private getValidEntry(key: string): MemoryEntry | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() >= entry.expiresAtMs) {
      this.store.delete(key);
      return null;
    }
    return entry;
  }

  async get(key: string): Promise<string | null> {
    return this.getValidEntry(key)?.value ?? null;
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    this.store.set(key, {
      value,
      expiresAtMs: Date.now() + ttlSeconds * 1000,
    });
  }

  async del(key: string): Promise<void> {
    this.store.delete(key);
  }

  async incrWithTtl(
    key: string,
    ttlSeconds: number
  ): Promise<{ count: number; ttlSeconds: number }> {
    const existing = this.getValidEntry(key);
    if (!existing) {
      this.store.set(key, {
        value: '1',
        expiresAtMs: Date.now() + ttlSeconds * 1000,
      });
      return { count: 1, ttlSeconds };
    }
    const next = Number(existing.value) + 1;
    existing.value = String(next);
    const remaining = Math.max(1, Math.ceil((existing.expiresAtMs - Date.now()) / 1000));
    return { count: next, ttlSeconds: remaining };
  }

  async ttl(key: string): Promise<number> {
    const entry = this.getValidEntry(key);
    if (!entry) return -2;
    return Math.max(0, Math.ceil((entry.expiresAtMs - Date.now()) / 1000));
  }

  async close(): Promise<void> {
    this.store.clear();
  }
}

export class RedisKVStore implements IKVStore {
  private readonly client: Redis;

  constructor(redisUrl: string) {
    this.client = new Redis(redisUrl, { maxRetriesPerRequest: 2 });
  }

  async get(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<void> {
    await this.client.set(key, value, 'EX', ttlSeconds);
  }

  async del(key: string): Promise<void> {
    await this.client.del(key);
  }

  async incrWithTtl(
    key: string,
    ttlSeconds: number
  ): Promise<{ count: number; ttlSeconds: number }> {
    const count = await this.client.incr(key);
    if (count === 1) {
      await this.client.expire(key, ttlSeconds);
      return { count, ttlSeconds };
    }
    const remaining = await this.client.ttl(key);
    return { count, ttlSeconds: remaining > 0 ? remaining : ttlSeconds };
  }

  async ttl(key: string): Promise<number> {
    return this.client.ttl(key);
  }

  async close(): Promise<void> {
    await this.client.quit();
  }
}

export function createKVStore(redisUrl?: string): IKVStore {
  if (redisUrl) {
    return new RedisKVStore(redisUrl);
  }
  return new MemoryKVStore();
}
