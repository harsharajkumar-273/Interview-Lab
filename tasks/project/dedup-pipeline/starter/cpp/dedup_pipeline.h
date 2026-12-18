// Collision-safe deduplication pipeline - YOUR IMPLEMENTATION GOES HERE.
//
// Read spec.md for the full contract. `adapter.cpp` talks to this class; you may
// restructure it (add files) as long as `lab::dispatch` keeps working.
//
// Design questions worth answering before you write code (and out loud):
//   1. What is a hash here - an identity or an index? What must be true before two
//      items are treated as the same blob?
//   2. What must a REJECTED item leave untouched?
//   3. Which steps in ingest() are read-modify-write, and where does the mutex go?
#pragma once

#include <cstddef>
#include <mutex>
#include <string>
#include <unordered_map>
#include <vector>

#include "json.hpp"

class DedupPipeline {
 public:
  static constexpr std::size_t kMaxIdLength = 64;
  static constexpr std::size_t kMaxContentBytes = 256;

  lab::Json set_hash(const lab::Json& strategy);
  lab::Json ingest(const lab::Json& id, const lab::Json& content);
  lab::Json ingest_batch(const lab::Json& items);
  lab::Json lookup(const lab::Json& id);
  lab::Json stats();
  lab::Json audit();

 private:
  // Hint (reshape freely): a blob is one distinct content, buckets index blobs by
  // hash, ids maps a client id onto a blob index.
  struct Blob {
    std::string content;
    std::string digest;
    std::string canonical_id;
  };

  mutable std::mutex mutex_;
  std::string strategy_ = "strong";
  std::vector<Blob> blobs_;
  std::unordered_map<std::string, std::vector<std::size_t>> buckets_;
  std::unordered_map<std::string, std::size_t> ids_;
  long long unique_bytes_ = 0;
  long long total_ingested_ = 0;
  long long collisions_ = 0;
  long long rejections_ = 0;
};
