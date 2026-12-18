// Rate limiter - YOUR IMPLEMENTATION GOES HERE.
//
// Read spec.md for the full contract. `adapter.cpp` talks to this class; you may
// restructure it (add files) as long as `lab::dispatch` keeps working.
//
// Questions worth answering in a comment (and out loud) before you code:
//   1. Is the token balance an integer or a continuous number, and where does the
//      remainder live between two calls?
//   2. Which single read-modify-write must be indivisible, and what should the
//      critical section cover?
//   3. When is it safe to forget a key's bucket entirely?
//
// Mutating operations take raw JSON values so that this class - not the adapter -
// stays the single place where validation and its error messages live.
#pragma once

#include <mutex>
#include <string>
#include <unordered_map>

#include "json.hpp"

class RateLimiter {
 public:
  static constexpr long long kDefaultCapacity = 10;
  static constexpr double kDefaultRefillPerSecond = 1.0;
  static constexpr long long kIdleTtlMs = 60000;

  /** Advance the injected logical clock by `ms`; return {"nowMs": now}. */
  lab::Json advance_clock(const lab::Json& raw_ms);

  /** Register the policy for a key. Throw std::invalid_argument on invalid input. */
  lab::Json configure(const lab::Json& raw_key, const lab::Json& raw_capacity, const lab::Json& raw_refill);

  /** Return {allowed, remaining, retryAfterMs?} for one acquire call. */
  lab::Json acquire(const lab::Json& raw_key, const lab::Json& raw_tokens);

  /** Snapshot for one key, or for the whole service when `key` is null. */
  lab::Json state(const lab::Json& key);

  lab::Json audit() const;

 private:
  struct Policy {
    long long capacity = kDefaultCapacity;
    double refill_per_second = kDefaultRefillPerSecond;
  };

  struct Bucket {
    double tokens = 0.0;
    long long last_refill_ms = 0;
    long long last_touched_ms = 0;
  };

  mutable std::mutex mutex_;
  std::unordered_map<std::string, Policy> policies_;
  std::unordered_map<std::string, Bucket> buckets_;
  long long now_ms_ = 0;
  long long requests_ = 0;
  long long allowed_ = 0;
  long long rejected_ = 0;
  long long granted_tokens_ = 0;
};
