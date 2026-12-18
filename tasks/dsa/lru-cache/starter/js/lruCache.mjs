/**
 * LRU cache - YOUR IMPLEMENTATION GOES HERE.
 *
 * Read spec.md for the full contract. `adapter.mjs` talks to this class; you may
 * restructure it (add files, split modules) as long as `dispatch` keeps working.
 *
 * Questions worth answering before you write code (also worth saying out loud):
 *   1. A Map alone gives O(1) lookup but not O(1) recency. What second
 *      structure makes "promote this key" and "drop the oldest key" constant
 *      time, and what invariant keeps the two agreeing?
 *   2. Which of your operations are allowed to change recency order?
 *   3. What is capacity 0, and what should put() report there?
 */

export class LruCache {
  constructor() {
    this.capacity = 0;
  }

  /** Set the capacity and clear the cache. Returns { ok: true, capacity }. */
  configure(capacity) {
    // TODO: validate; anything non-integral or negative throws an Error whose
    //       message contains "capacity".
    throw new Error('configure is not implemented yet');
  }

  /** Insert or update one entry. Returns { size, evicted: key-or-null }. */
  put(key, value) {
    // TODO: reject a bad key ("key must be"), update-in-place + promote,
    //       otherwise insert; evict the tail when full; capacity 0 stores
    //       nothing and reports the discarded key.
    throw new Error('put is not implemented yet');
  }

  /** Drop one entry if present. Returns { deleted, size }. */
  delete(key) {
    // TODO: absent keys are a normal outcome - do not throw.
    throw new Error('delete is not implemented yet');
  }

  /** Look one entry up. Returns { found, value }. */
  get(key) {
    // TODO: a hit promotes; a miss must leave recency order untouched.
    throw new Error('get is not implemented yet');
  }

  /**
   * Inspection hook. Returns { size, order } where order runs from most
   * recently used to least recently used (allowed to be O(size)).
   */
  state() {
    throw new Error('state is not implemented yet');
  }
}
