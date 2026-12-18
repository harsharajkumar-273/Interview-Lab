#include "dedup_pipeline.h"

#include <stdexcept>
#include <utility>

namespace {

// FNV-1a followed by a splitmix64 finaliser: cheap, deterministic and wide enough
// that the sample contents the suite uses never collide by accident.
std::uint64_t mix(const std::string& bytes) {
  std::uint64_t hash = 1469598103934665603ULL;
  for (unsigned char byte : bytes) {
    hash ^= byte;
    hash *= 1099511628211ULL;
  }
  hash += 0x9e3779b97f4a7c15ULL;
  hash = (hash ^ (hash >> 30)) * 0xbf58476d1ce4e5b9ULL;
  hash = (hash ^ (hash >> 27)) * 0x94d049bb133111ebULL;
  return hash ^ (hash >> 31);
}

std::string hex16(std::uint64_t value) {
  static const char* digits = "0123456789abcdef";
  std::string out(16, '0');
  for (int index = 15; index >= 0; --index) {
    out[static_cast<std::size_t>(index)] = digits[value & 0xF];
    value >>= 4;
  }
  return out;
}

std::string require_string(const lab::Json& value, const std::string& field) {
  if (!value.is_str()) throw std::invalid_argument(field + " must be a string");
  return value.text;
}

void validate_id(const std::string& id) {
  if (id.empty() || id.size() > DedupPipeline::kMaxIdLength) {
    throw std::invalid_argument("id must be a non-empty string of at most 64 chars, got \"" + id + "\"");
  }
  for (char c : id) {
    bool ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_' || c == '-';
    if (!ok) throw std::invalid_argument("id \"" + id + "\" must use only [A-Za-z0-9_-]");
  }
}

void validate_content(const std::string& content) {
  if (content.size() > DedupPipeline::kMaxContentBytes) {
    throw std::invalid_argument("content must be at most 256 UTF-8 bytes, got " + std::to_string(content.size()));
  }
}

}  // namespace

lab::Json DedupPipeline::set_hash(const lab::Json& strategy) {
  if (!strategy.is_str() || (strategy.text != "strong" && strategy.text != "weak")) {
    throw std::invalid_argument("strategy must be \"strong\" or \"weak\", got " + strategy.dump());
  }
  std::lock_guard<std::mutex> lock(mutex_);
  if (!blobs_.empty()) {
    throw std::invalid_argument("cannot change hash strategy while blobs are stored; reset state first");
  }
  strategy_ = strategy.text;
  lab::Json out = lab::Json::object();
  out.set("strategy", lab::Json(strategy_));
  return out;
}

std::string DedupPipeline::hash_locked(const std::string& content) const {
  if (strategy_ == "weak") {
    // Deliberately terrible: every content of the same byte length collides.
    return std::to_string(content.size());
  }
  return hex16(mix(content));
}

lab::Json DedupPipeline::ingest(const lab::Json& id, const lab::Json& content) {
  std::lock_guard<std::mutex> lock(mutex_);
  return ingest_locked(id, content);
}

lab::Json DedupPipeline::ingest_locked(const lab::Json& id, const lab::Json& content) {
  std::string id_text;
  std::string content_text;
  try {
    id_text = require_string(id, "id");
    validate_id(id_text);
    content_text = require_string(content, "content");
    validate_content(content_text);
  } catch (...) {
    rejections_ += 1;
    throw;
  }

  auto known = ids_.find(id_text);
  if (known != ids_.end() && blobs_[known->second].content != content_text) {
    rejections_ += 1;
    throw std::invalid_argument("id \"" + id_text + "\" is already bound to different content");
  }

  const std::string digest = hash_locked(content_text);
  std::size_t blob_index = blobs_.size();
  bool found = false;
  auto bucket = buckets_.find(digest);
  if (bucket != buckets_.end()) {
    for (std::size_t candidate : bucket->second) {
      if (blobs_[candidate].content == content_text) {
        blob_index = candidate;
        found = true;
        break;
      }
    }
    if (!found && !bucket->second.empty()) {
      // The hash matched an existing bucket but no byte comparison did.
      collisions_ += 1;
    }
  }
  if (!found) {
    DedupPipeline::Blob blob;
    blob.content = content_text;
    blob.digest = digest;
    blob.canonical_id = "blob-" + std::to_string(blobs_.size() + 1);
    blobs_.push_back(std::move(blob));
    buckets_[digest].push_back(blobs_.size() - 1);
    unique_bytes_ += static_cast<long long>(content_text.size());
  }

  const bool stored = known == ids_.end();
  if (stored) ids_[id_text] = blob_index;
  total_ingested_ += 1;

  lab::Json out = lab::Json::object();
  out.set("stored", lab::Json(stored));
  out.set("hash", lab::Json(digest));
  out.set("canonicalId", lab::Json(blobs_[blob_index].canonical_id));
  return out;
}

lab::Json DedupPipeline::ingest_batch(const lab::Json& items) {
  if (!items.is_arr()) throw std::invalid_argument("items must be an array of {id, content} objects");
  long long accepted = 0;
  lab::Json rejected_indexes = lab::Json::array();
  for (std::size_t index = 0; index < items.items.size(); ++index) {
    const lab::Json& item = items.items[index];
    if (!item.is_obj()) {
      {
        std::lock_guard<std::mutex> lock(mutex_);
        rejections_ += 1;
      }
      rejected_indexes.push(lab::Json(static_cast<long long>(index)));
      continue;
    }
    try {
      ingest(item["id"], item["content"]);
      accepted += 1;
    } catch (const std::exception&) {
      rejected_indexes.push(lab::Json(static_cast<long long>(index)));
    }
  }
  lab::Json out = lab::Json::object();
  out.set("accepted", lab::Json(accepted));
  out.set("rejected", lab::Json(static_cast<long long>(rejected_indexes.items.size())));
  out.set("rejectedIndexes", rejected_indexes);
  return out;
}

lab::Json DedupPipeline::lookup(const lab::Json& id) {
  std::lock_guard<std::mutex> lock(mutex_);
  lab::Json out = lab::Json::object();
  auto found = id.is_str() ? ids_.find(id.text) : ids_.end();
  if (found == ids_.end()) {
    out.set("content", lab::Json());
    out.set("canonicalId", lab::Json());
    return out;
  }
  out.set("content", lab::Json(blobs_[found->second].content));
  out.set("canonicalId", lab::Json(blobs_[found->second].canonical_id));
  return out;
}

lab::Json DedupPipeline::stats() {
  std::lock_guard<std::mutex> lock(mutex_);
  lab::Json out = lab::Json::object();
  out.set("uniqueBlobs", lab::Json(static_cast<long long>(blobs_.size())));
  out.set("uniqueBytes", lab::Json(unique_bytes_));
  out.set("totalIngested", lab::Json(total_ingested_));
  const double ratio =
      total_ingested_ == 0 ? 0.0 : static_cast<double>(total_ingested_ - static_cast<long long>(blobs_.size())) /
                                         static_cast<double>(total_ingested_);
  out.set("dedupRatio", lab::Json(ratio));
  return out;
}

lab::Json DedupPipeline::audit() {
  std::lock_guard<std::mutex> lock(mutex_);
  lab::Json out = lab::Json::object();
  out.set("uniqueBlobs", lab::Json(static_cast<long long>(blobs_.size())));
  out.set("ids", lab::Json(static_cast<long long>(ids_.size())));
  out.set("collisions", lab::Json(collisions_));
  out.set("rejections", lab::Json(rejections_));
  return out;
}
