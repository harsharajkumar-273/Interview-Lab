// Reservation service - YOUR IMPLEMENTATION GOES HERE.
//
// Read spec.md for the full contract. `adapter.cpp` talks to this class; you may
// restructure it (add files) as long as `lab::dispatch` keeps working.
//
// Design questions worth answering before you write code (and out loud):
//   1. Which of the two structures is the source of truth, and which is a cache?
//   2. What is the complete list of inconsistency classes, and what identifies each
//      one in a stable, assertable way?
//   3. How do you make "a dry run mutates nothing" true by construction?
//   4. In what order must the repairs run so a second pass finds nothing to do?
//   5. Where does the mutex go so the capacity check and the append are atomic?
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
  // Hints (reshape freely): one entry per reservation, a map of sku -> {onHand, reserved},
  // the quarantined indexes, the idempotency cache and the logical clock.
  struct Reservation {
    std::string id;
    std::string sku;
    long long qty = 0;
    long long created_at = 0;
  };

  mutable std::mutex mutex_;
  std::map<std::string, std::pair<long long, long long>> inventory_;
  std::vector<Reservation> reservations_;
  std::vector<long long> quarantined_;
  std::map<std::string, lab::Json> replay_;
  long long clock_ = 1;
  long long accepted_ = 0;
  long long rejected_ = 0;
  long long replayed_ = 0;
};
