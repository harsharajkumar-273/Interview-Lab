/**
 * Collision-safe deduplication pipeline - YOUR IMPLEMENTATION GOES HERE.
 *
 * Read spec.md for the full contract. `adapter.mjs` talks to this class; you may
 * restructure it (add files, split modules) as long as `dispatch` keeps working.
 *
 * Design questions worth answering before you write code (and out loud):
 *   1. What is a hash here - an identity or an index? What must be true before two
 *      items are treated as the same blob?
 *   2. What must a REJECTED item leave untouched? List the invariants first.
 *   3. `stored` is about the id-to-blob mapping, `uniqueBlobs` is about bytes. Keep
 *      the two ideas in separate counters.
 *   4. Which steps in ingest() are read-modify-write?
 */

const MAX_ID_LEN = 64;
const MAX_CONTENT_BYTES = 256;

export class DedupPipeline {
  constructor() {
    this.strategy = 'strong';
    // Hints (reshape freely): blobs are the distinct contents, buckets index them by
    // hash, ids map a client id onto a blob.
    this.blobs = [];
    this.buckets = new Map();
    this.ids = new Map();
    this.uniqueBytes = 0;
    this.totalIngested = 0;
    this.collisions = 0;
    this.rejections = 0;
  }

  /** Select the active hash strategy ("strong" | "weak"); refuse on a non-empty store. */
  setHash(strategy) {
    // TODO: validate the strategy, refuse when blobs are stored, then switch.
    throw new Error('setHash is not implemented yet');
  }

  /** Store one item: {stored, hash, canonicalId}; raises on bad input. */
  ingest(id, content) {
    // TODO: validate id then content; reject a conflicting id; hash into a bucket;
    //       byte-compare the candidates; create the blob or reuse it.
    throw new Error('ingest is not implemented yet');
  }

  /** Per-item isolation: {accepted, rejected, rejectedIndexes}. */
  ingestBatch(items) {
    throw new Error('ingestBatch is not implemented yet');
  }

  /** {content, canonicalId} for a known id, both null otherwise. */
  lookup(id) {
    throw new Error('lookup is not implemented yet');
  }

  /** {uniqueBlobs, uniqueBytes, totalIngested, dedupRatio}. */
  stats() {
    throw new Error('stats is not implemented yet');
  }

  /** {uniqueBlobs, ids, collisions, rejections}. */
  audit() {
    throw new Error('audit is not implemented yet');
  }
}
