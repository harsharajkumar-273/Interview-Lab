// Reference solution - deterministic feature flag service (C++).
//
// Bucketing is a pure static function of (flagKey, userId); the flag table is
// guarded by one mutex held only for short reads/writes, and rule evaluation
// happens before the rollout threshold.
#pragma once

#include <mutex>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <vector>

#include "json.hpp"

class FeatureFlagService {
 public:
  static constexpr int kBuckets = 100;

  struct Rule {
    std::string attribute;
    std::string op = "in";
    std::vector<std::string> values;
    std::string result = "on";

    bool matches(const std::unordered_map<std::string, std::string>& attributes) const;
  };

  struct Decision {
    bool on = false;
    int bucket = -1;
    std::string reason;
  };

  void create_flag(const std::string& key, long long rollout_percent, std::vector<Rule> rules);
  void update_rollout(const std::string& key, long long rollout_percent);
  Decision assign(const std::string& user_id, const std::string& flag_key,
                  const std::unordered_map<std::string, std::string>& attributes);
  lab::Json audit() const;

  static int bucket_for(const std::string& flag_key, const std::string& user_id);
  static void validate_rollout(long long value);

 private:
  struct Flag {
    long long rollout_percent = 0;
    std::vector<Rule> rules;
  };

  mutable std::mutex mutex_;
  std::unordered_map<std::string, Flag> flags_;
  std::unordered_set<std::string> users_;
  long long assignments_ = 0;
};
