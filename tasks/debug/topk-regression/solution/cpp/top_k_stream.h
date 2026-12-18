// Reference solution - top-K frequent items in a stream (C++).
//
// Same split as the other references: an unordered_map owns the counts, and
// top() imposes the order.
//
// The tie-break is the point. The comparator orders by count descending and then
// by std::string comparison ascending, which makes the ordering a total order
// over (count, item): the output depends only on the counters, never on
// insertion order or on hash-table iteration order. That is what lets two
// replicas - or a replay after a restart - print the same leaderboard.
//
// top() is O(d log d). A bounded heap of size k gives O(d log k); it needs an
// inverted comparator (worst element on top, tie-break reversed), which is the
// version to write after a profile, not before.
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
  std::unordered_map<std::string, long long> counts_;
  long long total_ = 0;
};
