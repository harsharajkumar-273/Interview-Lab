#include "reservation_service.h"

#include <stdexcept>

ReservationService::ReservationService() {
  // The catalog the service is deployed with; load_state replaces it outright.
}

// TODO: implement every method below.

lab::Json ReservationService::load_state(const lab::Json& args) {
  // TODO: validate the inventory shape (throw, message contains "inventory"), require
  //       reservations to be an array, classify each record as confirmed / released /
  //       invalid, seed the clock past the largest createdAt, reset the counters.
  throw std::logic_error("load_state is not implemented yet");
}

lab::Json ReservationService::audit() {
  // TODO: duplicates, quarantined records, orphans, ledger drift, oversell; sort by
  //       type then target; summarise all five type counts.
  throw std::logic_error("audit is not implemented yet");
}

lab::Json ReservationService::repair(const lab::Json& args) {
  // TODO: plan on a copy of the state, commit only when dryRun is false, report
  //       repaired / skipped / actions sorted by type then target.
  throw std::logic_error("repair is not implemented yet");
}

lab::Json ReservationService::reserve(const lab::Json& args) {
  // TODO: validate, replay the cached response, reject unknown SKUs, check capacity,
  //       then append the reservation and the ledger entry under the mutex.
  throw std::logic_error("reserve is not implemented yet");
}

lab::Json ReservationService::advance_clock(const lab::Json& args) {
  throw std::logic_error("advance_clock is not implemented yet");
}

lab::Json ReservationService::snapshot() {
  throw std::logic_error("snapshot is not implemented yet");
}
