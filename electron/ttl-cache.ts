export interface TtlCacheEntry<T> {
  value: T
  fetchedAt: number
}

export interface TtlCacheHit<T> extends TtlCacheEntry<T> {
  cached: true
}

export class TtlCache<T> {
  private readonly entries = new Map<string, TtlCacheEntry<T>>()

  constructor(
    private readonly ttlMs: number,
    private readonly now: () => number = Date.now
  ) {}

  get(key: string): TtlCacheHit<T> | null {
    const entry = this.entries.get(key)
    if (!entry) return null
    if (this.now() - entry.fetchedAt >= this.ttlMs) {
      this.entries.delete(key)
      return null
    }
    return { ...entry, cached: true }
  }

  set(key: string, value: T, fetchedAt = this.now()): TtlCacheEntry<T> {
    const entry = { value, fetchedAt }
    this.entries.set(key, entry)
    return entry
  }

  delete(key: string): void {
    this.entries.delete(key)
  }

  clear(): void {
    this.entries.clear()
  }

  size(): number {
    return this.entries.size
  }
}
