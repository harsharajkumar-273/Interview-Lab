// Reference solution - collision-safe deduplication pipeline (C++).
//
// The hash is a bucket index, never an identity: `buckets_` maps a hash to the blob
// indices that share it, and every candidate is compared byte-for-byte before it is
// merged. `canonical_id` is a sequence number for the same reason - deriving it from
// the hash would reintroduce exactly the bug the byte comparison prevents.
//
// One mutex covers the whole ingest path (bucket insert, id insert, counters), since
// each of those steps is a read-modify-write.
#pragma once

#include <cstddef>
#include <cstdint>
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
  struct Blob {
    std::string content;
    std::string digest;
    std::string canonical_id;
  };

  lab::Json ingest_locked(const lab::Json& id, const lab::Json& content);
  std::string hash_locked(const std::string& content) const;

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
