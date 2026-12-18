import { createHash } from 'node:crypto';

const MAX_ID_LEN = 64;
const MAX_CONTENT_BYTES = 256;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const STRATEGIES = new Set(['strong', 'weak']);

/** One distinct content, stored once and shared by every id that names it. */
class Blob {
  constructor(content, digest, canonicalId) {
    this.content = content;
    this.digest = digest;
    this.canonicalId = canonicalId;
  }
}

/**
 * Reference solution - collision-safe deduplication pipeline (JavaScript).
 *
 * The hash is a bucket index, never an identity: `buckets` maps a hash to the
 * blobs that share it and every candidate is compared byte-for-byte before it is
 * merged. `canonicalId` is a sequence number for the same reason - deriving it
 * from the hash would reintroduce the bug the comparison prevents.
 */
export class DedupPipeline {
  constructor() {
    this.strategy = 'strong';
    this.blobs = [];
    this.buckets = new Map();
    this.ids = new Map();
    this.uniqueBytes = 0;
    this.totalIngested = 0;
    this.collisions = 0;
    this.rejections = 0;
  }

  // ------------------------------------------------------------------- hashing
  setHash(strategy) {
    if (typeof strategy !== 'string' || !STRATEGIES.has(strategy)) {
      throw new Error(`strategy must be one of ${[...STRATEGIES].join(', ')}, got ${JSON.stringify(strategy)}`);
    }
    if (this.blobs.length > 0) {
      throw new Error('cannot change hash strategy while blobs are stored; reset state first');
    }
    this.strategy = strategy;
    return { strategy };
  }

  hash(rawBytes, content) {
    if (this.strategy === 'weak') {
      // Deliberately terrible: every content of the same byte length collides.
      return String(Buffer.byteLength(content, 'utf8'));
    }
    return createHash('sha256').update(rawBytes).digest('hex');
  }

  // -------------------------------------------------------------------- writes
  ingest(id, content) {
    this.validateId(id);
    this.validateContent(content);
    const known = this.ids.get(id);
    if (known !== undefined && known.content !== content) {
      this.rejections += 1;
      throw new Error(`id ${JSON.stringify(id)} is already bound to different content`);
    }

    const digest = this.hash(Buffer.from(content, 'utf8'), content);
    let blob;
    const bucket = this.buckets.get(digest);
    if (bucket) {
      blob = bucket.find((candidate) => candidate.content === content);
      if (blob === undefined && bucket.length > 0) {
        // The hash matched an existing bucket but no byte comparison did.
        this.collisions += 1;
      }
    }
    if (blob === undefined) {
      blob = new Blob(content, digest, `blob-${this.blobs.length + 1}`);
      this.blobs.push(blob);
      if (bucket) bucket.push(blob);
      else this.buckets.set(digest, [blob]);
      this.uniqueBytes += Buffer.byteLength(content, 'utf8');
    }

    const stored = known === undefined;
    if (stored) this.ids.set(id, blob);
    this.totalIngested += 1;
    return { stored, hash: digest, canonicalId: blob.canonicalId };
  }

  ingestBatch(items) {
    if (!Array.isArray(items)) throw new Error('items must be an array of {id, content} objects');
    let accepted = 0;
    const rejectedIndexes = [];
    items.forEach((item, index) => {
      if (item === null || typeof item !== 'object' || Array.isArray(item)) {
        this.rejections += 1;
        rejectedIndexes.push(index);
        return;
      }
      try {
        this.ingest(item.id, item.content);
        accepted += 1;
      } catch {
        rejectedIndexes.push(index);
      }
    });
    return { accepted, rejected: rejectedIndexes.length, rejectedIndexes };
  }

  // --------------------------------------------------------------------- reads
  lookup(id) {
    const blob = typeof id === 'string' ? this.ids.get(id) : undefined;
    if (blob === undefined) return { content: null, canonicalId: null };
    return { content: blob.content, canonicalId: blob.canonicalId };
  }

  stats() {
    return {
      uniqueBlobs: this.blobs.length,
      uniqueBytes: this.uniqueBytes,
      totalIngested: this.totalIngested,
      dedupRatio:
        this.totalIngested === 0 ? 0 : (this.totalIngested - this.blobs.length) / this.totalIngested,
    };
  }

  audit() {
    return {
      uniqueBlobs: this.blobs.length,
      ids: this.ids.size,
      collisions: this.collisions,
      rejections: this.rejections,
    };
  }

  // ------------------------------------------------------------------- helpers
  validateId(id) {
    if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
      this.rejections += 1;
      throw new Error(`id must be 1-${MAX_ID_LEN} chars of [A-Za-z0-9_-], got ${JSON.stringify(id)}`);
    }
  }

  validateContent(content) {
    if (typeof content !== 'string') {
      this.rejections += 1;
      throw new Error('content must be a string');
    }
    const size = Buffer.byteLength(content, 'utf8');
    if (size > MAX_CONTENT_BYTES) {
      this.rejections += 1;
      throw new Error(`content must be at most ${MAX_CONTENT_BYTES} UTF-8 bytes, got ${size}`);
    }
  }
}
