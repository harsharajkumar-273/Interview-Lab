#include "lru_cache.h"

#include <stdexcept>

// TODO: implement every method below. Build return values with
// lab::Json::object() + .set(key, value); arrays with lab::Json::array() +
// .push(value). Integral numbers must stay integral: lab::Json((long long) n).

long long LruCache::validated_capacity(double capacity) {
  // TODO: reject fractional / negative values with a message containing
  //       "capacity".
  throw std::logic_error("validated_capacity is not implemented yet");
}

void LruCache::require_key(const std::string& key) {
  // TODO: reject an empty key with a message containing "key must be".
  throw std::logic_error("require_key is not implemented yet");
}

lab::Json LruCache::configure(double capacity) {
  // TODO: validate, then clear both structures.
  throw std::logic_error("configure is not implemented yet");
}

lab::Json LruCache::put(const std::string& key, const lab::Json& value) {
  // TODO: reject a bad key; update-in-place + promote; otherwise insert and
  //       evict the tail when full. capacity 0 stores nothing and reports the
  //       discarded key as "evicted".
  throw std::logic_error("put is not implemented yet");
}

lab::Json LruCache::erase(const std::string& key) {
  // TODO: remove from both structures, report whether it was there.
  throw std::logic_error("erase is not implemented yet");
}

lab::Json LruCache::get(const std::string& key) {
  // TODO: look up first, promote second - a miss must leave the order alone.
  throw std::logic_error("get is not implemented yet");
}

lab::Json LruCache::state() const {
  // TODO: walk the recency list from the MRU end.
  throw std::logic_error("state is not implemented yet");
}
