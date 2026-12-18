#include "rate_limiter.h"

#include <algorithm>
#include <cmath>
#include <stdexcept>
#include <vector>

namespace {

// Slack for "at least N tokens" / "is full": buckets hold fractions, so exact
// equality is the wrong test.
constexpr double kEps = 1e-9;

long long whole(double tokens) { return static_cast<long long>(std::floor(tokens + kEps)); }

std::string require_text(const lab::Json& value, const std::string& message) {
  if (!value.is_str() || value.text.find_first_not_of(" \t\r\n") == std::string::npos) {
    throw std::invalid_argument(message);
  }
  return value.text;
}

long long require_integer(const lab::Json& value, const std::string& message) {
  if (!value.is_num() || std::isnan(value.number) || std::isinf(value.number)) {
    throw std::invalid_argument(message);
  }
  if (value.number != std::floor(value.number)) throw std::invalid_argument(message);
  return static_cast<long long>(value.number);
}

double require_number(const lab::Json& value, const std::string& message) {
  if (!value.is_num() || std::isnan(value.number) || std::isinf(value.number)) {
    throw std::invalid_argument(message);
  }
  return value.number;
}

}  // namespace

RateLimiter::Policy RateLimiter::policy_for(const std::string& key) const {
  auto found = policies_.find(key);
  return found == policies_.end() ? Policy{} : found->second;
}

void RateLimiter::refill(Bucket& bucket, const Policy& policy) {
  const long long elapsed = now_ms_ - bucket.last_refill_ms;
  if (elapsed <= 0) return;
  bucket.tokens = std::min(static_cast<double>(policy.capacity),
                           bucket.tokens + static_cast<double>(elapsed) * policy.refill_per_second / 1000.0);
  bucket.last_refill_ms = now_ms_;
}

double RateLimiter::project(const Bucket& bucket, const Policy& policy) const {
  const long long elapsed = now_ms_ - bucket.last_refill_ms;
  if (elapsed <= 0) return bucket.tokens;
  return std::min(static_cast<double>(policy.capacity),
                  bucket.tokens + static_cast<double>(elapsed) * policy.refill_per_second / 1000.0);
}

void RateLimiter::sweep() {
  if (buckets_.empty()) return;
  std::vector<std::string> expired;
  for (const auto& entry : buckets_) {
    const Bucket& bucket = entry.second;
    if (now_ms_ - bucket.last_touched_ms < kIdleTtlMs) continue;
    const Policy policy = policy_for(entry.first);
    // Only lossless drops: the bucket must already be full at "now".
    if (project(bucket, policy) + kEps >= static_cast<double>(policy.capacity)) expired.push_back(entry.first);
  }
  for (const auto& key : expired) buckets_.erase(key);
}

lab::Json RateLimiter::advance_clock(const lab::Json& raw_ms) {
  const long long ms = require_integer(raw_ms, "advance_clock.ms must be an integer number of milliseconds");
  if (ms < 0) throw std::invalid_argument("advance_clock.ms must not be negative");
  std::lock_guard<std::mutex> lock(mutex_);
  now_ms_ += ms;
  lab::Json out = lab::Json::object();
  out.set("nowMs", lab::Json(now_ms_));
  return out;
}

lab::Json RateLimiter::configure(const lab::Json& raw_key, const lab::Json& raw_capacity,
                                 const lab::Json& raw_refill) {
  // Validate everything before mutating: a rejected call leaves no trace.
  const std::string key = require_text(raw_key, "configure.key must be a non-empty string");
  const long long capacity = require_integer(raw_capacity, "configure.capacity must be an integer >= 1");
  if (capacity < 1) throw std::invalid_argument("configure.capacity must be an integer >= 1");
  const double refill = require_number(raw_refill, "configure.refillPerSecond must be a finite number >= 0");
  if (!(refill >= 0)) throw std::invalid_argument("configure.refillPerSecond must be a finite number >= 0");

  std::lock_guard<std::mutex> lock(mutex_);
  policies_[key] = Policy{capacity, refill};
  buckets_.erase(key);  // re-configuring starts that bucket over, full
  lab::Json out = lab::Json::object();
  out.set("ok", lab::Json(true));
  return out;
}

lab::Json RateLimiter::acquire(const lab::Json& raw_key, const lab::Json& raw_tokens) {
  const std::string key = require_text(raw_key, "acquire.key must be a non-empty string");
  const long long tokens = require_integer(raw_tokens, "acquire.tokens must be a positive integer");

  std::lock_guard<std::mutex> lock(mutex_);
  const Policy policy = policy_for(key);
  if (tokens < 1 || tokens > policy.capacity) {
    throw std::invalid_argument("acquire.tokens must be between 1 and the bucket capacity (" +
                                std::to_string(policy.capacity) + ")");
  }

  sweep();
  auto found = buckets_.find(key);
  if (found == buckets_.end()) {
    Bucket fresh;
    fresh.tokens = static_cast<double>(policy.capacity);
    fresh.last_refill_ms = now_ms_;
    fresh.last_touched_ms = now_ms_;
    found = buckets_.emplace(key, fresh).first;
  }
  Bucket& bucket = found->second;
  refill(bucket, policy);
  bucket.last_touched_ms = now_ms_;

  requests_ += 1;
  lab::Json out = lab::Json::object();
  if (bucket.tokens + kEps >= static_cast<double>(tokens)) {
    bucket.tokens = std::max(0.0, bucket.tokens - static_cast<double>(tokens));
    allowed_ += 1;
    granted_tokens_ += tokens;
    out.set("allowed", lab::Json(true));
    out.set("remaining", lab::Json(whole(bucket.tokens)));
    return out;
  }

  rejected_ += 1;
  out.set("allowed", lab::Json(false));
  out.set("remaining", lab::Json(whole(bucket.tokens)));
  if (policy.refill_per_second > 0) {
    // Round up: a hint a fraction of a millisecond early gets refused again.
    const double needed = static_cast<double>(tokens) - bucket.tokens;
    const double wait = std::ceil(needed * 1000.0 / policy.refill_per_second - kEps);
    out.set("retryAfterMs", lab::Json(static_cast<long long>(std::max(0.0, wait))));
  }
  return out;
}

lab::Json RateLimiter::state(const lab::Json& key) {
  std::lock_guard<std::mutex> lock(mutex_);
  sweep();

  if (!key.is_null()) {
    const std::string name = key.as_str();
    const Policy policy = policy_for(name);
    auto found = buckets_.find(name);
    lab::Json out = lab::Json::object();
    out.set("key", lab::Json(name));
    out.set("configured", lab::Json(policies_.count(name) > 0));
    out.set("tracked", lab::Json(found != buckets_.end()));
    out.set("capacity", lab::Json(policy.capacity));
    out.set("refillPerSecond", lab::Json(policy.refill_per_second));
    out.set("remaining", lab::Json(found == buckets_.end() ? policy.capacity : whole(project(found->second, policy))));
    out.set("nowMs", lab::Json(now_ms_));
    return out;
  }

  std::vector<std::string> keys;
  keys.reserve(policies_.size());
  for (const auto& entry : policies_) keys.push_back(entry.first);
  std::sort(keys.begin(), keys.end());

  std::vector<std::string> tracked;
  tracked.reserve(buckets_.size());
  for (const auto& entry : buckets_) tracked.push_back(entry.first);
  std::sort(tracked.begin(), tracked.end());

  lab::Json remaining = lab::Json::object();
  for (const auto& name : tracked) {
    remaining.set(name, lab::Json(whole(project(buckets_[name], policy_for(name)))));
  }

  lab::Json out = lab::Json::object();
  lab::Json key_list = lab::Json::array();
  for (const auto& name : keys) key_list.push(lab::Json(name));
  lab::Json tracked_list = lab::Json::array();
  for (const auto& name : tracked) tracked_list.push(lab::Json(name));
  out.set("keys", key_list);
  out.set("configured", lab::Json(static_cast<long long>(keys.size())));
  out.set("tracked", tracked_list);
  out.set("remaining", remaining);
  return out;
}

lab::Json RateLimiter::audit() const {
  std::lock_guard<std::mutex> lock(mutex_);
  lab::Json out = lab::Json::object();
  out.set("requests", lab::Json(requests_));
  out.set("allowed", lab::Json(allowed_));
  out.set("rejected", lab::Json(rejected_));
  out.set("grantedTokens", lab::Json(granted_tokens_));
  return out;
}
