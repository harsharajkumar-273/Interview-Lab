#include "lru_cache.h"

#include <cmath>
#include <stdexcept>

namespace {

lab::Json put_result(size_t size, const std::string& evicted, bool has_evicted) {
  lab::Json out = lab::Json::object();
  out.set("size", lab::Json(static_cast<long long>(size)));
  out.set("evicted", has_evicted ? lab::Json(evicted) : lab::Json());
  return out;
}

}  // namespace

long long LruCache::validated_capacity(double capacity) {
  if (std::isnan(capacity) || std::isinf(capacity) || capacity != std::floor(capacity)) {
    throw std::invalid_argument("capacity must be a whole number");
  }
  if (capacity < 0) throw std::invalid_argument("capacity must be non-negative");
  return static_cast<long long>(capacity);
}

void LruCache::require_key(const std::string& key) {
  if (key.empty()) throw std::invalid_argument("key must be a non-empty string");
}

lab::Json LruCache::configure(double capacity) {
  capacity_ = validated_capacity(capacity);
  order_.clear();
  index_.clear();
  lab::Json out = lab::Json::object();
  out.set("ok", lab::Json(true));
  out.set("capacity", lab::Json(capacity_));
  return out;
}

lab::Json LruCache::put(const std::string& key, const lab::Json& value) {
  require_key(key);

  auto found = index_.find(key);
  if (found != index_.end()) {
    // Update in place, then promote: an update is a use.
    found->second->value = value;
    order_.splice(order_.begin(), order_, found->second);
    return put_result(order_.size(), std::string(), false);
  }

  if (capacity_ == 0) {
    // Nothing is storable: the key we were handed is discarded immediately.
    return put_result(0, key, true);
  }

  std::string evicted;
  bool has_evicted = false;
  if (static_cast<long long>(order_.size()) >= capacity_) {
    const Entry& lru = order_.back();
    evicted = lru.key;
    has_evicted = true;
    index_.erase(lru.key);
    order_.pop_back();
  }

  order_.push_front(Entry{key, value});
  index_[key] = order_.begin();
  return put_result(order_.size(), evicted, has_evicted);
}

lab::Json LruCache::erase(const std::string& key) {
  require_key(key);
  auto found = index_.find(key);
  lab::Json out = lab::Json::object();
  if (found == index_.end()) {
    out.set("deleted", lab::Json(false));
    out.set("size", lab::Json(static_cast<long long>(order_.size())));
    return out;
  }
  order_.erase(found->second);
  index_.erase(found);
  out.set("deleted", lab::Json(true));
  out.set("size", lab::Json(static_cast<long long>(order_.size())));
  return out;
}

lab::Json LruCache::get(const std::string& key) {
  require_key(key);
  auto found = index_.find(key);
  lab::Json out = lab::Json::object();
  if (found == index_.end()) {
    out.set("found", lab::Json(false));
    out.set("value", lab::Json());
    return out;
  }
  order_.splice(order_.begin(), order_, found->second);
  out.set("found", lab::Json(true));
  out.set("value", found->second->value);
  return out;
}

lab::Json LruCache::state() const {
  lab::Json keys = lab::Json::array();
  for (const Entry& entry : order_) keys.push(lab::Json(entry.key));
  lab::Json out = lab::Json::object();
  out.set("size", lab::Json(static_cast<long long>(order_.size())));
  out.set("order", keys);
  return out;
}
