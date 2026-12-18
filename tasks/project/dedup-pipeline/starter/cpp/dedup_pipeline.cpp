#include "dedup_pipeline.h"

#include <stdexcept>

// TODO: implement every method below. Two starter strategies:
//   (a) hash into a bucket, then byte-compare the candidates before merging; or
//   (b) reason first, then code - but either way the weak hash must never merge
//       two different contents.

lab::Json DedupPipeline::set_hash(const lab::Json& strategy) {
  // TODO: validate "strong" / "weak", refuse when blobs are stored, then switch.
  throw std::logic_error("set_hash is not implemented yet");
}

lab::Json DedupPipeline::ingest(const lab::Json& id, const lab::Json& content) {
  // TODO: lock; validate id then content; reject a conflicting id; hash into a bucket;
  //       byte-compare the candidates; create the blob or reuse it; update counters.
  throw std::logic_error("ingest is not implemented yet");
}

lab::Json DedupPipeline::ingest_batch(const lab::Json& items) {
  // TODO: per-item isolation - accepted / rejected / rejectedIndexes.
  throw std::logic_error("ingest_batch is not implemented yet");
}

lab::Json DedupPipeline::lookup(const lab::Json& id) {
  // TODO: {"content", "canonicalId"} or both null.
  throw std::logic_error("lookup is not implemented yet");
}

lab::Json DedupPipeline::stats() {
  // TODO: {"uniqueBlobs", "uniqueBytes", "totalIngested", "dedupRatio"}.
  throw std::logic_error("stats is not implemented yet");
}

lab::Json DedupPipeline::audit() {
  // TODO: {"uniqueBlobs", "ids", "collisions", "rejections"}.
  throw std::logic_error("audit is not implemented yet");
}
