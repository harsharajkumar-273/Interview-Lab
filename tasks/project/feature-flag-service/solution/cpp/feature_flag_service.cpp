#include "feature_flag_service.h"

#include <cstdint>
#include <stdexcept>

namespace {

// FNV-1a followed by a splitmix64 finaliser: cheap, stable across runs and
// platforms, and uniformly distributed for sequential ids.
uint64_t mix(const std::string& flag_key, const std::string& user_id) {
  uint64_t hash = 1469598103934665603ULL;
  auto feed = [&hash](const std::string& text) {
    for (unsigned char byte : text) {
      hash ^= byte;
      hash *= 1099511628211ULL;
    }
  };
  feed(flag_key);
  hash ^= 0x00ULL;
  hash *= 1099511628211ULL;
  feed(user_id);
  hash += 0x9e3779b97f4a7c15ULL;
  hash = (hash ^ (hash >> 30)) * 0xbf58476d1ce4e5b9ULL;
  hash = (hash ^ (hash >> 27)) * 0x94d049bb133111ebULL;
  return hash ^ (hash >> 31);
}

}  // namespace

const char* op_name(const std::string& op) { return op.c_str(); }

bool FeatureFlagService::Rule::matches(const std::unordered_map<std::string, std::string>& attributes) const {
  auto found = attributes.find(attribute);
  if (found == attributes.end()) return false;
  const std::string& actual = found->second;
  if (op == "in") {
    for (const auto& value : values)
      if (value == actual) return true;
    return false;
  }
  if (op == "not_in") {
    for (const auto& value : values)
      if (value == actual) return false;
    return true;
  }
  if (op == "equals") return !values.empty() && values.front() == actual;
  throw std::invalid_argument("unsupported operator: " + op);
}

void FeatureFlagService::validate_rollout(long long value) {
  if (value < 0 || value > 100) {
    throw std::invalid_argument("rolloutPercent must be between 0 and 100, got " + std::to_string(value));
  }
}

void FeatureFlagService::create_flag(const std::string& key, long long rollout_percent, std::vector<Rule> rules) {
  if (key.empty()) throw std::invalid_argument("flag key must be a non-empty string");
  validate_rollout(rollout_percent);
  for (const auto& rule : rules) {
    if (rule.attribute.empty()) throw std::invalid_argument("rule.attribute is required");
    if (rule.op != "in" && rule.op != "not_in" && rule.op != "equals") {
      throw std::invalid_argument("unsupported operator: " + rule.op);
    }
    if (rule.result != "on" && rule.result != "off") {
      throw std::invalid_argument("rule.result must be 'on' or 'off', got " + rule.result);
    }
  }
  std::lock_guard<std::mutex> lock(mutex_);
  if (flags_.count(key)) throw std::invalid_argument("flag already exists: " + key);
  flags_[key] = Flag{rollout_percent, std::move(rules)};
}

void FeatureFlagService::update_rollout(const std::string& key, long long rollout_percent) {
  validate_rollout(rollout_percent);
  std::lock_guard<std::mutex> lock(mutex_);
  auto found = flags_.find(key);
  if (found == flags_.end()) throw std::invalid_argument("unknown flag: " + key);
  found->second.rollout_percent = rollout_percent;
}

FeatureFlagService::Decision FeatureFlagService::assign(
    const std::string& user_id, const std::string& flag_key,
    const std::unordered_map<std::string, std::string>& attributes) {
  std::vector<Rule> rules;
  long long rollout = 0;
  {
    std::lock_guard<std::mutex> lock(mutex_);
    assignments_ += 1;
    users_.insert(user_id);
    auto found = flags_.find(flag_key);
    if (found == flags_.end()) return Decision{false, -1, "unknown_flag"};
    rules = found->second.rules;  // copy: keep the lock section short
    rollout = found->second.rollout_percent;
  }

  const int bucket = bucket_for(flag_key, user_id);
  for (const auto& rule : rules) {
    if (rule.matches(attributes)) return Decision{rule.result == "on", bucket, "rule"};
  }
  return Decision{bucket < rollout, bucket, "rollout"};
}

lab::Json FeatureFlagService::audit() const {
  std::lock_guard<std::mutex> lock(mutex_);
  lab::Json out = lab::Json::object();
  out.set("assignments", lab::Json(assignments_));
  out.set("distinctUsers", lab::Json(static_cast<long long>(users_.size())));
  return out;
}

int FeatureFlagService::bucket_for(const std::string& flag_key, const std::string& user_id) {
  return static_cast<int>(mix(flag_key, user_id) % static_cast<uint64_t>(kBuckets));
}
