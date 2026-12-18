// Top-K frequent items - YOUR IMPLEMENTATION GOES HERE.
//
// Read spec.md for the full contract. `adapter.cpp` talks to this class; you may
// restructure it (add files) as long as lab::dispatch keeps working.
//
// Questions worth answering before you write code (also worth saying out loud):
//   1. Which structure owns the counts, and which decision owns the order?
//   2. What is the total order you return - write the comparator down, tie-break
//      included - and why must it not depend on insertion or hash order?
//   3. Where does validation go, relative to the counters you mutate?
#pragma once

#include <string>
#include <unordered_map>

#include "json.hpp"

class TopKStream {
 public:
  /** Add `count` occurrences of `item`. Returns {count, distinct}. */
  lab::Json push(const std::string& item, const lab::Json& raw_count);

  /** At most k entries: count desc, then item asc. Returns {items}. */
  lab::Json top(const lab::Json& raw_k);

  /** Returns {distinct, total}. */
  lab::Json state() const;

  /** 1 when the argument is absent, else an integer >= 1. Throws otherwise. */
  static long long validated_count(const lab::Json& raw);

  /** An integer >= 0. Throws otherwise. */
  static long long validated_k(const lab::Json& raw);

  /** Throws std::invalid_argument when the item is empty. */
  static void require_item(const std::string& item);

 private:
  // TODO: one structure for the counts, plus whatever you need for the running
  // total. The ordering is a decision, not a container - build it in top().
  std::unordered_map<std::string, long long> counts_;
  long long total_ = 0;
};
