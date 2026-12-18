// Reference solution - LRU cache with O(1) operations (C++).
//
// Design, and the tradeoff behind it:
//   * std::unordered_map gives O(1) key -> entry lookup;
//   * a std::list<Entry> holds the recency order with the MRU entry at the
//     front, and the map stores the list *iterator*, so promoting an entry is a
//     single std::list::splice - O(1), no pointer surgery, no reallocation;
//   * hand-rolled doubly linked nodes would save the list's two pointers per
//     entry, but splice() is the version a reviewer can verify in one read, and
//     the pointer arithmetic is exactly where LRU caches break in production;
//   * get() looks up first and promotes second: that statement order is what
//     makes a miss unable to reorder the list.
//
// Not thread safe by design - see spec.md non-goals. A shared serving cache
// would be sharded rather than guarded by one mutex.
#pragma once

#include <list>
#include <string>
#include <unordered_map>

#include "json.hpp"

class LruCache {
 public:
  /** Set the capacity and clear the cache. Returns {ok, capacity}. */
  lab::Json configure(double capacity);

  /** Insert or update. Returns {size, evicted}. */
  lab::Json put(const std::string& key, const lab::Json& value);

  /** Remove if present. Returns {deleted, size}. */
  lab::Json erase(const std::string& key);

  /** Look up, promoting on a hit. Returns {found, value}. */
  lab::Json get(const std::string& key);

  /** Inspection hook: O(size) walk from MRU to LRU. Returns {size, order}. */
  lab::Json state() const;

  /** Validate a raw capacity argument (it arrives as a JSON number). */
  static long long validated_capacity(double capacity);

  /** Validate a raw key argument. */
  static void require_key(const std::string& key);

 private:
  struct Entry {
    std::string key;
    lab::Json value;
  };

  using Order = std::list<Entry>;

  long long capacity_ = 0;
  Order order_;  // front() is the MRU entry, back() is the next to be evicted
  std::unordered_map<std::string, Order::iterator> index_;
};
