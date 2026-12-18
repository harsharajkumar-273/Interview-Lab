// LRU cache - YOUR IMPLEMENTATION GOES HERE.
//
// Read spec.md for the full contract. `adapter.cpp` talks to this class; you may
// restructure it (add files) as long as lab::dispatch keeps working.
//
// Questions worth answering before you write code (also worth saying out loud):
//   1. An unordered_map alone gives O(1) lookup but not O(1) recency. What second
//      structure makes "promote this key" and "drop the oldest key" constant
//      time, and what invariant keeps the two agreeing?
//   2. Which of your operations are allowed to change recency order?
//   3. What is capacity 0, and what should put() report there?
#pragma once

#include <string>
#include <unordered_map>

#include "json.hpp"

class LruCache {
 public:
  /** Set the capacity and clear the cache. Returns {ok, capacity}. */
  lab::Json configure(double capacity);

  /** Insert or update. Returns {size, evicted}. */
  lab::Json put(const std::string& key, const lab::Json& value);

  /** Remove if present. Returns {deleted, size}; absent is not an error. */
  lab::Json erase(const std::string& key);

  /** Look up, promoting on a hit only. Returns {found, value}. */
  lab::Json get(const std::string& key);

  /** Inspection hook: O(size) is fine. Returns {size, order} from MRU to LRU. */
  lab::Json state() const;

  /** Throw std::invalid_argument unless capacity is a non-negative integer. */
  static long long validated_capacity(double capacity);

  /** Throw std::invalid_argument unless key is non-empty. */
  static void require_key(const std::string& key);

 private:
  // TODO: pick your two structures and the invariant that keeps them in sync.
  // A hash map plus a recency list is the usual answer; std::list::splice is one
  // way to make "promote" O(1) without writing pointer surgery by hand.
  long long capacity_ = 0;
  std::unordered_map<std::string, std::string> unused_placeholder_;
};
