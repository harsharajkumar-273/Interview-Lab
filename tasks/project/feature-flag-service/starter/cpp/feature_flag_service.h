// Feature flag service - YOUR IMPLEMENTATION GOES HERE.
//
// Read spec.md for the full contract. `adapter.cpp` talks to this class; you may
// restructure it (add files) as long as `lab::dispatch` keeps working.
//
// Booleans to settle before coding (also worth saying out loud):
//   1. What makes a bucket deterministic, and what must it NOT depend on?
//   2. Rule precedence vs the rollout threshold, and behaviour on missing attributes.
//   3. Which counters must stay exact under concurrent assignment.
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

  /** Pure, deterministic mapping from (flagKey, userId) to [0, 100). */
  static int bucket_for(const std::string& flag_key, const std::string& user_id);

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
