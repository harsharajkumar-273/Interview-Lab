/**
 * Reference solution - top-K frequent items in a stream (JavaScript).
 *
 * Same split as the Python reference:
 *   * a plain `Map` owns the counts - O(1) average push;
 *   * `top` imposes the order, sorting by (count desc, item asc).
 *
 * The tie-break is the whole point of the exercise: it makes the ordering a
 * total order over (count, item), so the output depends only on the counters and
 * never on insertion order or Map iteration order. Two replicas replaying the
 * same events in different orders therefore print the same leaderboard.
 *
 * `top` is O(d log d). A bounded heap of size k would be O(d log k), but the
 * inverted comparator it needs (worst element on top, tie-break reversed) is
 * exactly where bugs hide; sort first, optimise when a profile says so.
 *
 * Node is single threaded, so there is no locking here. A shared counter store
 * would need sharding or a concurrency-safe map - see the follow-up questions.
 */

function validatedCount(value) {
  if (value === undefined || value === null) return 1;
  if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isInteger(value)) {
    throw new Error(`count must be an integer >= 1, got ${JSON.stringify(value ?? null)}`);
  }
  if (value < 1) throw new Error(`count must be >= 1, got ${value}`);
  return value;
}

function validatedK(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isInteger(value)) {
    throw new Error(`k must be a non-negative integer, got ${JSON.stringify(value ?? null)}`);
  }
  if (value < 0) throw new Error(`k must be >= 0, got ${value}`);
  return value;
}

function requireItem(item) {
  if (typeof item !== 'string' || item.length === 0) {
    throw new Error(`item must be a non-empty string, got ${JSON.stringify(item ?? null)}`);
  }
}

export class TopKStream {
  constructor() {
    this.counts = new Map();
    this.total = 0;
  }

  push(item, count) {
    // Validate before mutating: a rejected push must be a no-op.
    requireItem(item);
    const increment = validatedCount(count);

    const next = (this.counts.get(item) ?? 0) + increment;
    this.counts.set(item, next);
    this.total += increment;
    return { count: next, distinct: this.counts.size };
  }

  top(k) {
    const limit = validatedK(k);
    const entries = [...this.counts.entries()].map(([item, count]) => ({ item, count }));
    entries.sort((a, b) => (b.count - a.count) || (a.item < b.item ? -1 : a.item > b.item ? 1 : 0));
    return { items: entries.slice(0, limit) };
  }

  state() {
    return { distinct: this.counts.size, total: this.total };
  }
}
