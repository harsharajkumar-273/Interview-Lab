/**
 * Reference solution - thread-safe multi-key token bucket rate limiter (JS).
 *
 * Design notes worth saying out loud:
 *   - the balance is continuous: refill is computed lazily from the injected
 *     logical clock and capped at capacity, so no fraction is lost and a long
 *     idle period never overfills;
 *   - `advanceClock` is the only time source - there is no Date.now() here;
 *   - `acquire` reads, decides and writes the balance in one synchronous block
 *     with no `await` inside it. Node runs that block to completion, so the
 *     read-modify-write is atomic (the harness note says the promise-driven
 *     concurrency case degenerates to sequential calls for a synchronous
 *     dispatch - the invariant it asserts is still exact);
 *   - eviction is lossless: a bucket is only dropped when it would already be
 *     full, so re-creating it at capacity equals having refilled it.
 */

export const DEFAULT_CAPACITY = 10;
export const DEFAULT_REFILL_PER_SECOND = 1;
export const IDLE_TTL_MS = 60000;

// Slack for "at least N tokens" / "is full" comparisons. Buckets accumulate
// fractions, so exact equality is the wrong test.
const EPS = 1e-9;

const whole = (tokens) => Math.floor(tokens + EPS);

export class RateLimiter {
  constructor() {
    this.nowMs = 0;
    this.policies = new Map(); // key -> { capacity, refillPerSecond }
    this.buckets = new Map(); // key -> { tokens, lastRefillMs, lastTouchedMs }
    this.requests = 0;
    this.allowed = 0;
    this.rejected = 0;
    this.grantedTokens = 0;
  }

  // ------------------------------------------------------------------- clock
  advanceClock(ms) {
    if (typeof ms !== 'number' || !Number.isInteger(ms)) {
      throw new Error('advance_clock.ms must be an integer number of milliseconds');
    }
    if (ms < 0) throw new Error('advance_clock.ms must not be negative');
    this.nowMs += ms;
    return { nowMs: this.nowMs };
  }

  // ---------------------------------------------------------------- policies
  configure(key, capacity, refillPerSecond) {
    if (typeof key !== 'string' || !key.trim()) {
      throw new Error('configure.key must be a non-empty string');
    }
    if (typeof capacity !== 'number' || !Number.isInteger(capacity) || capacity < 1) {
      throw new Error('configure.capacity must be an integer >= 1');
    }
    if (typeof refillPerSecond !== 'number' || !Number.isFinite(refillPerSecond) || refillPerSecond < 0) {
      throw new Error('configure.refillPerSecond must be a finite number >= 0');
    }
    // Validate first, mutate second: a rejected call leaves nothing behind.
    this.policies.set(key, { capacity, refillPerSecond });
    this.buckets.delete(key); // re-configuring starts the bucket over, full
    return { ok: true };
  }

  // ----------------------------------------------------------------- acquire
  acquire(key, tokens = 1) {
    if (typeof key !== 'string' || !key.trim()) throw new Error('acquire.key must be a non-empty string');
    if (typeof tokens !== 'number' || !Number.isInteger(tokens)) {
      throw new Error('acquire.tokens must be a positive integer');
    }

    const { capacity, refillPerSecond } = this.policyFor(key);
    if (tokens < 1 || tokens > capacity) {
      throw new Error(`acquire.tokens must be between 1 and the bucket capacity (${capacity})`);
    }

    this.sweep();
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { tokens: capacity, lastRefillMs: this.nowMs, lastTouchedMs: this.nowMs };
      this.buckets.set(key, bucket);
    }
    this.refill(bucket, capacity, refillPerSecond);
    bucket.lastTouchedMs = this.nowMs;

    this.requests += 1;
    if (bucket.tokens + EPS >= tokens) {
      bucket.tokens = Math.max(0, bucket.tokens - tokens);
      this.allowed += 1;
      this.grantedTokens += tokens;
      return { allowed: true, remaining: whole(bucket.tokens) };
    }

    this.rejected += 1;
    const out = { allowed: false, remaining: whole(bucket.tokens) };
    if (refillPerSecond > 0) {
      // Round up: a hint a fraction of a millisecond early just gets the client
      // refused again.
      const needed = tokens - bucket.tokens;
      out.retryAfterMs = Math.max(0, Math.ceil((needed * 1000) / refillPerSecond - EPS));
    }
    return out;
  }

  // ------------------------------------------------------------ introspection
  state(key = null) {
    this.sweep();
    if (key !== null && key !== undefined) {
      const { capacity, refillPerSecond } = this.policyFor(key);
      const bucket = this.buckets.get(key);
      return {
        key,
        configured: this.policies.has(key),
        tracked: Boolean(bucket),
        capacity,
        refillPerSecond,
        remaining: bucket ? whole(this.project(bucket, capacity, refillPerSecond)) : capacity,
        nowMs: this.nowMs,
      };
    }
    const keys = [...this.policies.keys()].sort();
    const tracked = [...this.buckets.keys()].sort();
    const remaining = {};
    for (const trackedKey of tracked) {
      const { capacity, refillPerSecond } = this.policyFor(trackedKey);
      remaining[trackedKey] = whole(this.project(this.buckets.get(trackedKey), capacity, refillPerSecond));
    }
    return { keys, configured: keys.length, tracked, remaining };
  }

  audit() {
    return {
      requests: this.requests,
      allowed: this.allowed,
      rejected: this.rejected,
      grantedTokens: this.grantedTokens,
    };
  }

  // ------------------------------------------------------------------ helpers
  policyFor(key) {
    return this.policies.get(key) ?? { capacity: DEFAULT_CAPACITY, refillPerSecond: DEFAULT_REFILL_PER_SECOND };
  }

  refill(bucket, capacity, refillPerSecond) {
    const elapsed = this.nowMs - bucket.lastRefillMs;
    if (elapsed <= 0) return;
    bucket.tokens = Math.min(capacity, bucket.tokens + (elapsed * refillPerSecond) / 1000);
    bucket.lastRefillMs = this.nowMs;
  }

  /** Balance this bucket would have at `now`, without mutating it. */
  project(bucket, capacity, refillPerSecond) {
    const elapsed = this.nowMs - bucket.lastRefillMs;
    if (elapsed <= 0) return bucket.tokens;
    return Math.min(capacity, bucket.tokens + (elapsed * refillPerSecond) / 1000);
  }

  /** Drop buckets that are idle past the TTL *and* would be full anyway. */
  sweep() {
    if (this.buckets.size === 0) return;
    for (const [key, bucket] of [...this.buckets]) {
      if (this.nowMs - bucket.lastTouchedMs < IDLE_TTL_MS) continue;
      const { capacity, refillPerSecond } = this.policyFor(key);
      if (this.project(bucket, capacity, refillPerSecond) + EPS >= capacity) this.buckets.delete(key);
    }
  }
}
