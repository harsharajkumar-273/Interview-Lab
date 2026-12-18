#include "feature_flag_service.h"

#include <stdexcept>

// TODO: implement every method below. Two starter strategies:

bool FeatureFlagService::Rule::matches(const std::unordered_map<std::string, std::string>& attributes) const {
  // TODO: "in" / "not_in" / "equals"; a missing attribute never matches.
  throw std::logic_error("Rule::matches is not implemented yet");
}

void FeatureFlagService::create_flag(const std::string& key, long long rollout_percent, std::vector<Rule> rules) {
  // TODO: validate key + rollout_percent (0..100), reject duplicates, store under the mutex.
  throw std::logic_error("create_flag is not implemented yet");
}

void FeatureFlagService::update_rollout(const std::string& key, long long rollout_percent) {
  // TODO: validate, update under the mutex, throw on unknown key.
  throw std::logic_error("update_rollout is not implemented yet");
}

FeatureFlagService::Decision FeatureFlagService::assign(
    const std::string& user_id, const std::string& flag_key,
    const std::unordered_map<std::string, std::string>& attributes) {
  // TODO: audit counters, unknown-flag path (bucket -1, reason "unknown_flag"),
  //       bucket lookup, rule evaluation, rollout threshold.
  throw std::logic_error("assign is not implemented yet");
}

lab::Json FeatureFlagService::audit() const {
  lab::Json out = lab::Json::object();
  out.set("assignments", lab::Json(assignments_));
  out.set("distinctUsers", lab::Json(static_cast<long long>(users_.size())));
  return out;
}

int FeatureFlagService::bucket_for(const std::string& flag_key, const std::string& user_id) {
  // Hint: hash (flag_key + '\0' + user_id) and mix it well - FNV-1a followed by a
  // splitmix64 finaliser is one option. Any well-distributed deterministic
  // function is accepted; the suite asserts properties, not bucket values.
  throw std::logic_error("bucket_for is not implemented yet");
}
