/**
 * Top-K frequent items - YOUR IMPLEMENTATION GOES HERE.
 *
 * Read spec.md for the full contract. `adapter.mjs` talks to this class; you may
 * restructure it (add files, split modules) as long as `dispatch` keeps working.
 *
 * Questions worth answering before you write code (also worth saying out loud):
 *   1. Which structure owns the counts, and which decision owns the order?
 *   2. What is the total order you return - write the comparator down,
 *      tie-break included - and why must it not depend on insertion order?
 *   3. Where does validation go, relative to the counters you mutate?
 */

export class TopKStream {
  constructor() {
    this.counts = new Map();
    this.total = 0;
  }

  /**
   * Add `count` occurrences of `item` (1 when omitted).
   * Returns { count: this item's new total, distinct: items seen }.
   */
  push(item, count) {
    // TODO: reject a bad item ("item") and a bad increment ("count") before
    //       touching any counter, then accumulate.
    throw new Error('push is not implemented yet');
  }

  /**
   * Return { items: [{ item, count }, ...] } with at most k entries.
   * Order: count descending, then item ascending (plain string comparison).
   */
  top(k) {
    // TODO: k is a query parameter - 0 is legal, larger than distinct is legal,
    //       negative is not.
    throw new Error('top is not implemented yet');
  }

  /** Return { distinct: items seen, total: occurrences pushed }. */
  state() {
    throw new Error('state is not implemented yet');
  }
}
