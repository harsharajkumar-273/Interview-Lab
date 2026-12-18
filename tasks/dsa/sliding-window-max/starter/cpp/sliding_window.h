// Sliding window maximum - YOUR IMPLEMENTATION GOES HERE.
//
// Read spec.md for the full contract. `adapter.cpp` talks to this class; you may
// restructure it (add files) as long as lab::dispatch keeps working.
//
// Questions worth answering before you write code (also worth saying out loud):
//   1. Which candidates can still become the maximum of a later window, and which
//      can be discarded the moment a bigger value arrives?
//   2. What is the loop order - discard, append, evict - and which of those
//      comparisons is strict?
//   3. What do size 1, size n and size n + 1 return?
//   4. Which queries advance `operations`, and which must not?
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
  // TODO: the series, the counter, and whatever candidate structure your design
  // needs. Think about whether it must survive between calls - it does not.
  std::vector<double> values_;
  long long operations_ = 0;
};
