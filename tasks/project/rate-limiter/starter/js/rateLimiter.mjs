/**
 * Rate limiter - YOUR IMPLEMENTATION GOES HERE.
 *
 * Read spec.md for the full contract. `adapter.mjs` talks to this class; you may
 * restructure it (add files, split modules) as long as `dispatch` keeps working.
 *
 * Questions worth answering in a comment (and out loud) before you write code:
 *   1. Is the token balance an integer or a continuous number, and where does
 *      the remainder live between two calls?
 *   2. Which single read-modify-write must be indivisible, and what should the
 *      critical section cover?
 *   3. When is it safe to forget a key's bucket entirely?
 */

export const DEFAULT_CAPACITY = 10;
export const DEFAULT_REFILL_PER_SECOND = 1;
export const IDLE_TTL_MS = 60000;

export class RateLimiter {
  constructor() {
    this.nowMs = 0;
    // Suggested shape: key -> policy, and key -> mutable bucket state.
    this.policies = new Map();
    this.buckets = new Map();
    this.requests = 0;
    this.allowed = 0;
    this.rejected = 0;
    this.grantedTokens = 0;
  }

  /** Advance the injected logical clock by `ms`; return { nowMs }. */
  advanceClock(ms) {
    // TODO: validate ms (integer, not negative), then move the clock. This clock
    //       is the only time source in the service.
    throw new Error('advanceClock is not implemented yet');
  }

  /** Register the policy for `key`. Throw on invalid input. */
  configure(key, capacity, refillPerSecond) {
    // TODO: validate key / capacity / refillPerSecond first, then store the
    //       policy and reset that key's bucket to full.
    throw new Error('configure is not implemented yet');
  }

  /** Return { allowed, remaining, retryAfterMs? }. */
  acquire(key, tokens = 1) {
    // TODO: refill from elapsed logical time (capped at capacity), decide, write
    //       the balance back and update the audit counters in one step.
    throw new Error('acquire is not implemented yet');
  }

  /** Snapshot for one key, or for the whole service when `key` is null. */
  state(key = null) {
    // TODO: per-key { key, configured, tracked, capacity, refillPerSecond,
    //       remaining, nowMs }. Must not create state.
    throw new Error('state is not implemented yet');
  }

  audit() {
    // TODO: { requests, allowed, rejected, grantedTokens }.
    throw new Error('audit is not implemented yet');
  }
}
