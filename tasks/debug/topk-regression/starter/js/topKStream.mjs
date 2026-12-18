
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
    entries.sort((a, b) => b.count - a.count);
    return { items: entries };
  }

  state() {
    return { distinct: this.counts.size, total: this.total };
  }
}
