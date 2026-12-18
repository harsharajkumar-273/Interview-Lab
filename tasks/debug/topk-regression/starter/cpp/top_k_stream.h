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
