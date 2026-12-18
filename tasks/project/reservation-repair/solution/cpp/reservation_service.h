// Reference solution - reservation service with detect / repair / prevent (C++).
//
// The reservation set is the source of truth and the ledger is a cache of it, so every
// repair rewrites the ledger and never edits a reservation to match it. repair() plans
// against a copy of the state and commits only when dryRun is false, which makes
// "a dry run mutates nothing" a structural property rather than a promise.
//
// One mutex covers the whole reserve path, so the capacity check and the append are a
// single read-modify-write and concurrent callers cannot oversell a SKU.
#pragma once

#include <map>
#include <mutex>
#include <string>
#include <utility>
#include <vector>

#include "json.hpp"

class ReservationService {
 public:
  ReservationService();

  lab::Json load_state(const lab::Json& args);
  lab::Json audit();
  lab::Json repair(const lab::Json& args);
  lab::Json reserve(const lab::Json& args);
  lab::Json advance_clock(const lab::Json& args);
  lab::Json snapshot();

 private:
  struct Reservation {
    std::string id;
    std::string sku;
    long long qty = 0;
    long long created_at = 0;
  };

  std::vector<lab::Json> plan_repair(std::map<std::string, std::pair<long long, long long>>& inventory,
                                     std::vector<Reservation>& records);
  long long committed(const std::string& sku, const std::vector<Reservation>& records) const;
  std::string next_id();

  mutable std::mutex mutex_;
  std::map<std::string, std::pair<long long, long long>> inventory_;  // sku -> {onHand, reserved}
  std::vector<Reservation> reservations_;
  std::vector<long long> quarantined_;
  std::map<std::string, lab::Json> replay_;
  long long clock_ = 1;
  long long accepted_ = 0;
  long long rejected_ = 0;
  long long replayed_ = 0;
  long long auto_ = 0;
};
