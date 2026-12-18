/**
 * Fixed-window, in-memory rate limiter.
 *
 * LIMITATION: state lives in a single server instance's memory. On serverless
 * platforms (Vercel) each instance has its own counters and they reset on cold
 * start, so this is a best-effort brake, not a guarantee. Supabase Auth applies
 * its own server-side rate limits to sign-in, sign-up and password emails.
 * For stronger guarantees use a shared store (e.g. Upstash Redis).
 */
type Bucket = { count: number; resetAt: number };

export function createRateLimiter(opts: { limit: number; windowMs: number; now?: () => number }) {
  const buckets = new Map<string, Bucket>();
  const now = opts.now ?? Date.now;

  return {
    check(key: string): { ok: boolean; retryAfterMs: number; remaining: number } {
      const t = now();
      if (buckets.size > 10_000) {
        for (const [k, b] of buckets) if (b.resetAt <= t) buckets.delete(k);
      }
      let bucket = buckets.get(key);
      if (!bucket || bucket.resetAt <= t) {
        bucket = { count: 0, resetAt: t + opts.windowMs };
        buckets.set(key, bucket);
      }
      bucket.count += 1;
      const ok = bucket.count <= opts.limit;
      return { ok, retryAfterMs: ok ? 0 : bucket.resetAt - t, remaining: Math.max(0, opts.limit - bucket.count) };
    },
  };
}

/** Shared limiters for sensitive endpoints (per instance). */
export const authLimiter = createRateLimiter({ limit: 10, windowMs: 60_000 });
export const inviteLimiter = createRateLimiter({ limit: 20, windowMs: 60_000 });
