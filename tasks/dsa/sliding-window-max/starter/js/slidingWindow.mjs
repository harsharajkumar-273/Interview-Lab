/**
 * Sliding window maximum - YOUR IMPLEMENTATION GOES HERE.
 *
 * Read spec.md for the full contract. `adapter.mjs` talks to this class; you may
 * restructure it (add files, split modules) as long as `dispatch` keeps working.
 *
 * Questions worth answering before you write code (also worth saying out loud):
 *   1. Which candidates can still become the maximum of a later window, and
 *      which can be discarded the moment a bigger value arrives?
 *   2. What is the loop order - discard, append, evict - and which of those
 *      comparisons is strict?
 *   3. What do size 1, size n and size n + 1 return?
 *   4. Which queries advance `operations`, and which must not?
 */

export class SlidingWindow {
  constructor() {
    this.values = [];
    this.operations = 0;
  }

  /**
   * Replace the series and reset the operation counter.
   * Returns { length }. Throws for a non-array or a non-finite element, with
   * "values" in the message.
   */
  init(values) {
    // TODO: validate, store, reset the counter.
    throw new Error('init is not implemented yet');
  }

  /**
   * Maximum of every window of `size`, left to right.
   * Returns { maxima } with n - size + 1 entries, or an empty array when
   * size > n. Must be O(n) in the series length.
   */
  maxWindow(size) {
    // TODO: validate size ("size"), count the call, then one linear pass with a
    //       monotonic structure of candidate indices.
    throw new Error('maxWindow is not implemented yet');
  }

  /**
   * Maximum of the single window starting at `index`.
   * Returns { value } or { value: null } when the window is not entirely inside
   * the series.
   */
  maxAt(index, size) {
    // TODO: validate index ("index") and size ("size"); out of range is a normal
    //       answer, not an error.
    throw new Error('maxAt is not implemented yet');
  }

  /** Returns { operations: accepted window queries since the last init }. */
  state() {
    throw new Error('state is not implemented yet');
  }
}
