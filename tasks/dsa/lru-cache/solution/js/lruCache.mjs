/**
 * Reference solution - LRU cache with O(1) operations (JavaScript).
 *
 * Same two-structure design as the Python reference, for the same reasons:
 *   * `Map` gives O(1) key -> node lookup and preserves nothing about recency;
 *   * a doubly linked list of those nodes gives O(1) promote and O(1) drop-tail;
 *   * sentinel head/tail nodes keep the pointer surgery branch-free;
 *   * a miss returns before touching the list, so a read can never reorder it.
 *
 * Node is single threaded, so no locks. In a real service this class would need
 * one (or a striped/CLOCK approximation) before it is shared across workers.
 */

class Node {
  constructor(key = null, value = null) {
    this.key = key;
    this.value = value;
    this.prev = null;
    this.next = null;
  }
}

function validatedCapacity(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`capacity must be a non-negative integer, got ${JSON.stringify(value ?? null)}`);
  }
  if (!Number.isInteger(value)) {
    throw new Error(`capacity must be a whole number, got ${value}`);
  }
  if (value < 0) {
    throw new Error(`capacity must be non-negative, got ${value}`);
  }
  return value;
}

function requireKey(key) {
  if (typeof key !== 'string' || key.length === 0) {
    throw new Error(`key must be a non-empty string, got ${JSON.stringify(key ?? null)}`);
  }
}

export class LruCache {
  constructor() {
    this.capacity = 0;
    this.nodes = new Map();
    this.head = new Node();
    this.tail = new Node();
    this.head.next = this.tail;
    this.tail.prev = this.head;
  }

  // ------------------------------------------------------------------ config
  configure(capacity) {
    this.capacity = validatedCapacity(capacity);
    this.nodes.clear();
    this.head.next = this.tail;
    this.tail.prev = this.head;
    return { ok: true, capacity: this.capacity };
  }

  // ------------------------------------------------------------------ writes
  put(key, value) {
    requireKey(key);

    const existing = this.nodes.get(key);
    if (existing !== undefined) {
      existing.value = value;
      this.#moveToFront(existing);
      return { size: this.nodes.size, evicted: null };
    }

    if (this.capacity === 0) {
      // Nothing can be stored: the key is discarded the moment it arrives.
      return { size: 0, evicted: key };
    }

    let evicted = null;
    if (this.nodes.size >= this.capacity) {
      const lru = this.tail.prev;
      this.#unlink(lru);
      this.nodes.delete(lru.key);
      evicted = lru.key;
    }

    const node = new Node(key, value);
    this.nodes.set(key, node);
    this.#pushFront(node);
    return { size: this.nodes.size, evicted };
  }

  delete(key) {
    requireKey(key);
    const node = this.nodes.get(key);
    if (node === undefined) return { deleted: false, size: this.nodes.size };
    this.#unlink(node);
    this.nodes.delete(key);
    return { deleted: true, size: this.nodes.size };
  }

  // ------------------------------------------------------------------- reads
  get(key) {
    requireKey(key);
    const node = this.nodes.get(key);
    // Look up first, promote second: that ordering *is* the no-spurious-promotion rule.
    if (node === undefined) return { found: false, value: null };
    this.#moveToFront(node);
    return { found: true, value: node.value };
  }

  state() {
    const order = [];
    for (let node = this.head.next; node !== this.tail; node = node.next) order.push(node.key);
    return { size: this.nodes.size, order };
  }

  // ---------------------------------------------------------------- internals
  #unlink(node) {
    node.prev.next = node.next;
    node.next.prev = node.prev;
  }

  #pushFront(node) {
    node.prev = this.head;
    node.next = this.head.next;
    this.head.next.prev = node;
    this.head.next = node;
  }

  #moveToFront(node) {
    if (this.head.next === node) return; // already MRU
    this.#unlink(node);
    this.#pushFront(node);
  }
}
