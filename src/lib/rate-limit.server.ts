/**
 * In-memory sliding-window rate limiter for public and authentication server endpoints.
 * Bounds memory usage by pruning expired keys and capping total tracked buckets.
 */

interface RateBucket {
  timestamps: number[];
  expiresAt: number;
}

const GLOBAL_RATE_LIMIT_KEY = "__roxpresso_rate_limits__";
const MAX_BUCKETS = 4_000;

function getStore(): Map<string, RateBucket> {
  const g = globalThis as Record<string, unknown>;
  let store = g[GLOBAL_RATE_LIMIT_KEY] as Map<string, RateBucket> | undefined;
  if (!store) {
    store = new Map();
    g[GLOBAL_RATE_LIMIT_KEY] = store;
  }
  return store;
}

function pruneStore(store: Map<string, RateBucket>, now: number): void {
  if (store.size < 200) return;
  for (const [key, bucket] of store.entries()) {
    if (bucket.expiresAt <= now) {
      store.delete(key);
    }
  }
  // Hard cap to prevent memory exhaustion under spoofed-IP flooding
  if (store.size > MAX_BUCKETS) {
    const excess = store.size - MAX_BUCKETS;
    let removed = 0;
    for (const key of store.keys()) {
      store.delete(key);
      removed += 1;
      if (removed >= excess) break;
    }
  }
}

export function extractClientIp(request: Request | undefined): string {
  if (!request) return "unknown";
  const candidates = [
    request.headers.get("cf-connecting-ip"),
    request.headers.get("x-real-ip"),
    request.headers.get("x-forwarded-for")?.split(",")[0],
  ];
  for (const raw of candidates) {
    const cleaned = raw?.trim();
    if (cleaned && cleaned.length <= 64) {
      return cleaned;
    }
  }
  return "local";
}

export function checkRateLimit(options: {
  bucket: string;
  key: string;
  maxRequests: number;
  windowMs: number;
  now?: number;
}): { allowed: true; remaining: number } | { allowed: false; retryAfterSec: number } {
  const now = options.now ?? Date.now();
  const store = getStore();
  pruneStore(store, now);

  const compositeKey = `${options.bucket}:${options.key}`;
  const cutoff = now - options.windowMs;
  const existing = store.get(compositeKey);
  const recent = existing ? existing.timestamps.filter((ts) => ts > cutoff) : [];

  if (recent.length >= options.maxRequests) {
    const oldest = recent[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
    store.set(compositeKey, {
      timestamps: recent,
      expiresAt: oldest + options.windowMs,
    });
    return { allowed: false, retryAfterSec };
  }

  recent.push(now);
  store.set(compositeKey, {
    timestamps: recent,
    expiresAt: now + options.windowMs,
  });
  return { allowed: true, remaining: Math.max(0, options.maxRequests - recent.length) };
}

export function resetRateLimitsForTest(): void {
  const g = globalThis as Record<string, unknown>;
  delete g[GLOBAL_RATE_LIMIT_KEY];
}
