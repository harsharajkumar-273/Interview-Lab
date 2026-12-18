/**
 * Feature flag service - YOUR IMPLEMENTATION GOES HERE.
 *
 * Read spec.md for the full contract. `adapter.mjs` talks to this class; you may
 * restructure it (add files, split modules) as long as `dispatch` keeps working.
 *
 * Booleans to settle before coding (also worth saying out loud):
 *   1. What makes a bucket deterministic, and what must it NOT depend on?
 *   2. Rule precedence vs the rollout threshold, and behaviour on missing attributes.
 *   3. Which counters need to stay exact under concurrent assignment.
 */

const BUCKETS = 100;

export class FeatureFlagService {
  constructor() {
    this.flags = new Map();
    this.assignments = 0;
    this.users = new Set();
  }

  createFlag(key, rolloutPercent = 0, rules = []) {
    // TODO: validate key / rolloutPercent, parse rules, reject duplicates.
    throw new Error('createFlag is not implemented yet');
  }

  updateRollout(key, rolloutPercent) {
    // TODO: validate, update the existing flag, raise on unknown key.
    throw new Error('updateRollout is not implemented yet');
  }

  assign(userId, flagKey, attributes = {}) {
    // TODO: return { on, bucket, reason } where reason is
    //       'rule' | 'rollout' | 'unknown_flag'.
    throw new Error('assign is not implemented yet');
  }

  /** Pure, deterministic mapping from (flagKey, userId) to [0, 100). */
  static bucketFor(flagKey, userId) {
    // Hint: node:crypto is available. Any well-distributed hash is accepted -
    // the suite asserts properties, not literal bucket values.
    throw new Error('bucketFor is not implemented yet');
  }

  audit() {
    return { assignments: this.assignments, distinctUsers: this.users.size };
  }
}
