// Reference solution - thread-safe multi-key token bucket rate limiter (C++).
//
// Design notes worth saying out loud:
//   * the balance is continuous: refill is computed lazily from the injected
//     logical clock and capped at capacity, so no fraction is lost and a long
//     idle period never overfills the bucket;
//   * advance_clock() is the only time source - no std::chrono in this file;
//   * acquire() is one indivisible read-decide-write under a single mutex. A
//     production limiter would keep the same critical section but shard it per
//     key (or use a lock per bucket) so hot keys do not contend globally;
//   * eviction is lossless: a bucket is only dropped when it would already be
//     full, so re-creating it at capacity is identical to having refilled it.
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

  lab::Json advance_clock(const lab::Json& raw_ms);
  lab::Json configure(const lab::Json& raw_key, const lab::Json& raw_capacity, const lab::Json& raw_refill);
  lab::Json acquire(const lab::Json& raw_key, const lab::Json& raw_tokens);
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

  Policy policy_for(const std::string& key) const;
  void refill(Bucket& bucket, const Policy& policy);
  double project(const Bucket& bucket, const Policy& policy) const;
  void sweep();

  mutable std::mutex mutex_;
  std::unordered_map<std::string, Policy> policies_;
  std::unordered_map<std::string, Bucket> buckets_;
  long long now_ms_ = 0;
  long long requests_ = 0;
  long long allowed_ = 0;
  long long rejected_ = 0;
  long long granted_tokens_ = 0;
};
