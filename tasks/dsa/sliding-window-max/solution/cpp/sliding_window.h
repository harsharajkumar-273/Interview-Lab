// Reference solution - sliding window maximum with bounded memory (C++).
//
// Same design as the other references:
//   * max_window keeps a monotonic deque (an index ring over a pre-sized vector,
//     so a 50k series does not allocate per element) of indices whose values
//     strictly decrease from the front. Each index is pushed once and popped
//     once: O(n) amortised overall;
//   * loop order: drop dominated candidates, append the new index, then evict the
//     index that just fell out of the window (<= i - size);
//   * max_at scans its single window - O(size) per point query - which keeps the
//     structure single-purpose. A sparse table would answer in O(1) at
//     O(n log n) build cost and 2x memory.
//
// Integral values are emitted as integral JSON by lab::Json itself (the dumper
// prints whole doubles as integers), so no special casing is needed here.
#pragma once

#include <string>
#include <vector>

#include "json.hpp"

class SlidingWindow {
 public:
  /** Replace the series and reset the operation counter. Returns {length}. */
  lab::Json init(const lab::Json& raw_values);

  /** Maximum of every window of `size`. Returns {maxima}. */
  lab::Json max_window(const lab::Json& raw_size);

  /** Maximum of the single window at `index`. Returns {value}; null when out of range. */
  lab::Json max_at(const lab::Json& raw_index, const lab::Json& raw_size);

  /** Returns {operations}. */
  lab::Json state() const;

  static std::vector<double> validated_values(const lab::Json& raw);
  static long long validated_size(const lab::Json& raw);
  static long long validated_index(const lab::Json& raw);

 private:
  std::vector<double> values_;
  long long operations_ = 0;
};
