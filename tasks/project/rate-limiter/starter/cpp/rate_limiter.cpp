#include "rate_limiter.h"

#include <stdexcept>

// TODO: implement every method below. Suggested order: validation helpers, then
// the refill/project pair, then acquire, then state() and the eviction sweep.

lab::Json RateLimiter::advance_clock(const lab::Json& raw_ms) {
  // TODO: validate ms (integer, not negative), then move the clock under the
  //       mutex. This clock is the only time source in the service.
  throw std::logic_error("advance_clock is not implemented yet");
}

lab::Json RateLimiter::configure(const lab::Json& raw_key, const lab::Json& raw_capacity,
                                 const lab::Json& raw_refill) {
  // TODO: validate key / capacity / refillPerSecond before mutating anything,
  //       then store the policy and reset that key's bucket to full.
  throw std::logic_error("configure is not implemented yet");
}

lab::Json RateLimiter::acquire(const lab::Json& raw_key, const lab::Json& raw_tokens) {
  // TODO: refill from elapsed logical time (capped at capacity), decide, write the
  //       balance back and update the audit counters in one atomic step.
  //       retryAfterMs rounds up and is absent when the policy can never refill.
  throw std::logic_error("acquire is not implemented yet");
}

lab::Json RateLimiter::state(const lab::Json& key) {
  // TODO: per-key {key, configured, tracked, capacity, refillPerSecond, remaining,
  //       nowMs}, or the whole-service {keys, configured, tracked, remaining}.
  //       Must not create state.
  throw std::logic_error("state is not implemented yet");
}

lab::Json RateLimiter::audit() const {
  // TODO: {requests, allowed, rejected, grantedTokens}.
  throw std::logic_error("audit is not implemented yet");
}
