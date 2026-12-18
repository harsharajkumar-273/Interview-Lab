/**
 * Reference solution - sliding window maximum with bounded memory (JavaScript).
 *
 * Same design as the Python reference:
 *   * `maxWindow` keeps a monotonic deque of indices whose values strictly
 *     decrease from the front; each index is pushed once and popped once, so the
 *     scan is O(n) amortised even though the inner while loop is not O(1) per
 *     iteration (the pops are bounded by the pushes);
 *   * loop order: drop dominated candidates, append the new index, then evict the
 *     index that just fell out (`<= i - size`);
 *   * `maxAt` scans its single window - O(size) per query, which is fine for a
 *     point query. A sparse table would make it O(1) at O(n log n) build cost.
 *
 * The deque is an index ring over a plain array: no object churn on a 50k series.
 */

function validatedValues(raw) {
  if (!Array.isArray(raw)) throw new Error('values must be an array of numbers');
  for (let i = 0; i < raw.length; i += 1) {
    const value = raw[i];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new Error(`values must be an array of numbers, element ${i} is not a finite number`);
    }
  }
  return raw.slice();
}

function validatedSize(raw) {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || !Number.isInteger(raw)) {
    throw new Error(`size must be a positive integer, got ${JSON.stringify(raw ?? null)}`);
  }
  if (raw < 1) throw new Error(`size must be >= 1, got ${raw}`);
  return raw;
}

function validatedIndex(raw) {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || !Number.isInteger(raw)) {
    throw new Error(`index must be an integer, got ${JSON.stringify(raw ?? null)}`);
  }
  return raw;
}

export class SlidingWindow {
  constructor() {
    this.values = [];
    this.operations = 0;
  }

  init(values) {
    this.values = validatedValues(values);
    this.operations = 0;
    return { length: this.values.length };
  }

  maxWindow(size) {
    const width = validatedSize(size);
    this.operations += 1;

    const values = this.values;
    const count = values.length;
    if (width > count) return { maxima: [] }; // no complete window exists

    const deque = new Array(count);
    let head = 0;
    let tail = 0; // deque is deque[head .. tail-1]
    const maxima = new Array(count - width + 1);
    let filled = 0;

    for (let i = 0; i < count; i += 1) {
      const value = values[i];
      while (tail > head && values[deque[tail - 1]] <= value) tail -= 1; // dominated
      deque[tail] = i;
      tail += 1;
      if (deque[head] <= i - width) head += 1; // fell out of the window
      if (i >= width - 1) {
        maxima[filled] = values[deque[head]];
        filled += 1;
      }
    }
    return { maxima };
  }

  maxAt(index, size) {
    const start = validatedIndex(index);
    const width = validatedSize(size);
    this.operations += 1;

    const stop = start + width;
    if (start < 0 || stop > this.values.length) return { value: null };
    let best = this.values[start];
    for (let i = start + 1; i < stop; i += 1) {
      if (this.values[i] > best) best = this.values[i];
    }
    return { value: best };
  }

  state() {
    return { operations: this.operations };
  }
}
