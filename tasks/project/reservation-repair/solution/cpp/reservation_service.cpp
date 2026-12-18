#include "reservation_service.h"

#include <algorithm>
#include <cmath>
#include <set>
#include <stdexcept>

namespace {

const char* const kIssueTypes[] = {"double_booked", "ledger_mismatch", "orphaned_reservation",
                                  "duplicate_idempotency_key", "invalid_reservation"};

enum class RecordStatus { Invalid, Released, Confirmed };

std::string require_str(const lab::Json& value, const std::string& field) {
  if (!value.is_str()) throw std::invalid_argument(field + " must be a string, got " + value.dump());
  return value.text;
}

long long require_int(const lab::Json& value, const std::string& field, long long minimum) {
  if (!value.is_num() || value.as_num() != std::floor(value.as_num()) || value.as_num() < minimum) {
    throw std::invalid_argument(field + " must be an integer >= " + std::to_string(minimum) + ", got " +
                                value.dump());
  }
  return static_cast<long long>(value.as_num());
}

// One ordering rule for issues and actions: type ascending, then target ascending.
struct SortKey {
  std::string type;
  bool numeric = false;
  long long number = 0;
  std::string text;
};

SortKey key_of(const lab::Json& entry) {
  SortKey key;
  key.type = entry.get_str("type", "");
  if (entry.has("sku")) {
    key.text = entry["sku"].as_str();
  } else if (entry.has("reservationId")) {
    key.text = entry["reservationId"].as_str();
  } else {
    key.numeric = true;
    key.number = entry.get_int("index", 0);
  }
  return key;
}

bool key_less(const SortKey& a, const SortKey& b) {
  if (a.type != b.type) return a.type < b.type;
  if (a.numeric != b.numeric) return a.numeric < b.numeric;
  if (a.numeric) return a.number < b.number;
  return a.text < b.text;
}

void sort_entries(std::vector<lab::Json>& entries) {
  std::vector<std::pair<SortKey, lab::Json>> decorated;
  decorated.reserve(entries.size());
  for (auto& entry : entries) decorated.emplace_back(key_of(entry), entry);
  std::stable_sort(decorated.begin(), decorated.end(),
                   [](const auto& a, const auto& b) { return key_less(a.first, b.first); });
  for (std::size_t index = 0; index < decorated.size(); ++index) entries[index] = decorated[index].second;
}

RecordStatus classify(const lab::Json& record) {
  if (!record.is_obj()) return RecordStatus::Invalid;
  const lab::Json& id = record["id"];
  const lab::Json& sku = record["sku"];
  const lab::Json& qty = record["qty"];
  const lab::Json& status = record["status"];
  const lab::Json& created = record["createdAt"];
  if (!id.is_str() || id.text.empty()) return RecordStatus::Invalid;
  if (!sku.is_str() || sku.text.empty()) return RecordStatus::Invalid;
  if (!qty.is_num() || qty.as_num() != std::floor(qty.as_num()) || qty.as_num() <= 0) return RecordStatus::Invalid;
  if (status.text != "confirmed" && status.text != "released") return RecordStatus::Invalid;
  if (!created.is_num() || created.as_num() != std::floor(created.as_num()) || created.as_num() < 0) {
    return RecordStatus::Invalid;
  }
  return status.text == "released" ? RecordStatus::Released : RecordStatus::Confirmed;
}

lab::Json action(const std::string& type, const std::string& field, const std::string& target) {
  lab::Json out = lab::Json::object();
  out.set("type", lab::Json(type));
  out.set(field, lab::Json(target));
  return out;
}

lab::Json rejection(const std::string& reason, const std::string& key, bool has_key, const std::string& sku,
                    long long qty, long long committed) {
  lab::Json out = lab::Json::object();
  out.set("accepted", lab::Json(false));
  out.set("reason", lab::Json(reason));
  out.set("reservationId", has_key ? lab::Json(key) : lab::Json());
  out.set("sku", lab::Json(sku));
  out.set("qty", lab::Json(qty));
  out.set("committed", lab::Json(committed));
  return out;
}

}  // namespace

ReservationService::ReservationService() {
  inventory_["sku-chair"] = {10, 0};
  inventory_["sku-desk"] = {4, 0};
}

// ------------------------------------------------------------------------ load
lab::Json ReservationService::load_state(const lab::Json& args) {
  const lab::Json& raw_inventory = args["inventory"];
  if (!raw_inventory.is_obj()) {
    throw std::invalid_argument("inventory must be an object of sku -> {onHand, reserved}");
  }
  std::map<std::string, std::pair<long long, long long>> parsed;
  for (const auto& field : raw_inventory.fields) {
    if (field.first.empty() || !field.second.is_obj()) {
      throw std::invalid_argument("inventory entry \"" + field.first + "\" must be an object with onHand and reserved");
    }
    parsed[field.first] = {require_int(field.second["onHand"],
                                       "inventory entry \"" + field.first + "\" onHand", 0),
                           require_int(field.second["reserved"],
                                       "inventory entry \"" + field.first + "\" reserved", 0)};
  }

  const lab::Json& raw_reservations = args["reservations"];
  if (!raw_reservations.is_arr()) {
    throw std::invalid_argument("reservations must be an array of reservation records");
  }

  std::vector<Reservation> records;
  std::vector<long long> quarantined;
  long long max_created = 0;
  for (std::size_t index = 0; index < raw_reservations.items.size(); ++index) {
    const lab::Json& raw = raw_reservations.items[index];
    RecordStatus status = classify(raw);
    if (status == RecordStatus::Invalid) {
      quarantined.push_back(static_cast<long long>(index));
      continue;
    }
    if (status == RecordStatus::Released) continue;
    Reservation record;
    record.id = raw["id"].text;
    record.sku = raw["sku"].text;
    record.qty = static_cast<long long>(raw["qty"].as_num());
    record.created_at = static_cast<long long>(raw["createdAt"].as_num());
    max_created = std::max(max_created, record.created_at);
    records.push_back(std::move(record));
  }

  std::lock_guard<std::mutex> lock(mutex_);
  inventory_ = std::move(parsed);
  reservations_ = std::move(records);
  quarantined_ = std::move(quarantined);
  replay_.clear();
  accepted_ = rejected_ = replayed_ = 0;
  auto_ = 0;
  clock_ = std::max(max_created + 1, 1LL);

  lab::Json out = lab::Json::object();
  out.set("ok", lab::Json(true));
  out.set("reservations", lab::Json(static_cast<long long>(reservations_.size())));
  out.set("inventory", lab::Json(static_cast<long long>(inventory_.size())));
  return out;
}

// ---------------------------------------------------------------------- detect
lab::Json ReservationService::audit() {
  std::lock_guard<std::mutex> lock(mutex_);
  std::vector<lab::Json> issues;

  std::map<std::string, long long> counts;
  for (const auto& record : reservations_) counts[record.id] += 1;
  for (const auto& entry : counts) {
    if (entry.second <= 1) continue;
    lab::Json issue = lab::Json::object();
    issue.set("type", lab::Json("duplicate_idempotency_key"));
    issue.set("reservationId", lab::Json(entry.first));
    issue.set("count", lab::Json(entry.second));
    issues.push_back(issue);
  }

  for (long long index : quarantined_) {
    lab::Json issue = lab::Json::object();
    issue.set("type", lab::Json("invalid_reservation"));
    issue.set("index", lab::Json(index));
    issues.push_back(issue);
  }

  for (const auto& record : reservations_) {
    if (inventory_.count(record.sku)) continue;
    lab::Json issue = lab::Json::object();
    issue.set("type", lab::Json("orphaned_reservation"));
    issue.set("reservationId", lab::Json(record.id));
    issues.push_back(issue);
  }

  for (const auto& entry : inventory_) {
    const long long committed_total = committed(entry.first, reservations_);
    if (entry.second.second != committed_total) {
      lab::Json issue = lab::Json::object();
      issue.set("type", lab::Json("ledger_mismatch"));
      issue.set("sku", lab::Json(entry.first));
      issue.set("recorded", lab::Json(entry.second.second));
      issue.set("expected", lab::Json(committed_total));
      issues.push_back(issue);
    }
    if (committed_total > entry.second.first) {
      lab::Json issue = lab::Json::object();
      issue.set("type", lab::Json("double_booked"));
      issue.set("sku", lab::Json(entry.first));
      issue.set("committed", lab::Json(committed_total));
      issue.set("onHand", lab::Json(entry.second.first));
      issues.push_back(issue);
    }
  }

  sort_entries(issues);

  lab::Json summary = lab::Json::object();
  for (const char* type : kIssueTypes) summary.set(type, lab::Json(0LL));
  for (const auto& issue : issues) {
    const std::string type = issue.get_str("type", "");
    summary.set(type, lab::Json(summary[type].as_int() + 1));
  }

  lab::Json array = lab::Json::array();
  for (const auto& issue : issues) array.push(issue);

  lab::Json out = lab::Json::object();
  out.set("issues", array);
  out.set("summary", summary);
  return out;
}

// ---------------------------------------------------------------------- repair
lab::Json ReservationService::repair(const lab::Json& args) {
  const bool dry_run = args.get_bool("dryRun", false);
  std::lock_guard<std::mutex> lock(mutex_);

  // Plan against a copy: a dry run never touches the committed state at all.
  auto planned_inventory = inventory_;
  auto planned_records = reservations_;
  std::vector<lab::Json> actions = plan_repair(planned_inventory, planned_records);

  std::vector<lab::Json> sorted = actions;
  sort_entries(sorted);

  if (!dry_run) {
    inventory_ = std::move(planned_inventory);
    reservations_ = std::move(planned_records);
    for (const auto& entry : actions) {
      const std::string type = entry.get_str("type", "");
      if (type == "drop_duplicate_reservation" || type == "release_orphaned_reservation" ||
          type == "release_reservation") {
        // A released reservation is no longer a response this process can replay.
        replay_.erase(entry.get_str("reservationId", ""));
      }
    }
  }

  lab::Json array = lab::Json::array();
  for (const auto& entry : sorted) array.push(entry);

  lab::Json out = lab::Json::object();
  out.set("repaired", lab::Json(dry_run ? 0LL : static_cast<long long>(actions.size())));
  out.set("skipped", lab::Json(static_cast<long long>(quarantined_.size())));
  out.set("actions", array);
  return out;
}

std::vector<lab::Json> ReservationService::plan_repair(
    std::map<std::string, std::pair<long long, long long>>& inventory, std::vector<Reservation>& records) {
  std::vector<lab::Json> actions;

  // 1. Duplicate idempotency keys: keep the first occurrence, drop the rest.
  std::set<std::string> seen;
  std::vector<Reservation> kept;
  for (const auto& record : records) {
    if (!seen.insert(record.id).second) {
      actions.push_back(action("drop_duplicate_reservation", "reservationId", record.id));
      continue;
    }
    kept.push_back(record);
  }
  records = std::move(kept);

  // 2. Orphans point at a SKU that no longer exists: release them.
  kept.clear();
  for (const auto& record : records) {
    if (!inventory.count(record.sku)) {
      actions.push_back(action("release_orphaned_reservation", "reservationId", record.id));
      continue;
    }
    kept.push_back(record);
  }
  records = std::move(kept);

  // 3. Oversell: release newest first until the SKU fits.
  for (auto& entry : inventory) {
    const long long on_hand = entry.second.first;
    long long committed_total = 0;
    for (const auto& record : records)
      if (record.sku == entry.first) committed_total += record.qty;
    while (committed_total > on_hand) {
      std::size_t victim = records.size();
      for (std::size_t index = 0; index < records.size(); ++index) {
        if (records[index].sku != entry.first) continue;
        if (victim == records.size() || records[index].created_at > records[victim].created_at ||
            (records[index].created_at == records[victim].created_at && records[index].id > records[victim].id)) {
          victim = index;
        }
      }
      if (victim == records.size()) break;
      committed_total -= records[victim].qty;
      actions.push_back(action("release_reservation", "reservationId", records[victim].id));
      records.erase(records.begin() + static_cast<std::ptrdiff_t>(victim));
    }
  }

  // 4. Reconcile the ledger against the reservation set we just repaired.
  for (auto& entry : inventory) {
    long long committed_total = 0;
    for (const auto& record : records)
      if (record.sku == entry.first) committed_total += record.qty;
    if (entry.second.second != committed_total) {
      entry.second.second = committed_total;
      actions.push_back(action("reconcile_ledger", "sku", entry.first));
    }
  }

  return actions;
}

// --------------------------------------------------------------------- reserve
lab::Json ReservationService::reserve(const lab::Json& args) {
  const std::string sku = require_str(args["sku"], "sku");
  if (sku.empty()) throw std::invalid_argument("sku must be a non-empty string");
  const long long qty = require_int(args["qty"], "qty", 1);
  const lab::Json& raw_key = args["reservationId"];
  const bool has_key = !raw_key.is_null();
  std::string key;
  if (has_key) {
    key = require_str(raw_key, "reservationId");
    if (key.empty()) throw std::invalid_argument("reservationId must be a non-empty string");
  }

  std::lock_guard<std::mutex> lock(mutex_);

  if (has_key) {
    auto cached = replay_.find(key);
    if (cached != replay_.end()) {
      if (cached->second.get_str("sku", "") != sku || cached->second.get_int("qty", 0) != qty) {
        throw std::invalid_argument("reservationId \"" + key + "\" was already used for a different request");
      }
      replayed_ += 1;
      return cached->second;
    }
    for (const auto& record : reservations_) {
      if (record.id == key) {
        throw std::invalid_argument("reservationId \"" + key + "\" already exists in the ledger");
      }
    }
  }

  const long long committed_total = committed(sku, reservations_);
  auto entry = inventory_.find(sku);
  if (entry == inventory_.end()) {
    rejected_ += 1;
    return rejection("unknown_sku", key, has_key, sku, qty, 0);
  }
  if (committed_total + qty > entry->second.first) {
    rejected_ += 1;
    return rejection("insufficient_inventory", key, has_key, sku, qty, committed_total);
  }

  const std::string new_id = has_key ? key : next_id();
  Reservation record;
  record.id = new_id;
  record.sku = sku;
  record.qty = qty;
  record.created_at = clock_;
  reservations_.push_back(record);
  clock_ += 1;
  entry->second.second += qty;
  accepted_ += 1;

  lab::Json response = lab::Json::object();
  response.set("accepted", lab::Json(true));
  response.set("reason", lab::Json("reserved"));
  response.set("reservationId", lab::Json(new_id));
  response.set("sku", lab::Json(sku));
  response.set("qty", lab::Json(qty));
  response.set("committed", lab::Json(committed_total + qty));
  if (has_key) replay_[key] = response;
  return response;
}

// ----------------------------------------------------------------------- clock
lab::Json ReservationService::advance_clock(const lab::Json& args) {
  const long long ticks = require_int(args["ticks"], "ticks", 0);
  std::lock_guard<std::mutex> lock(mutex_);
  clock_ += ticks;
  lab::Json out = lab::Json::object();
  out.set("clock", lab::Json(clock_));
  return out;
}

// ----------------------------------------------------------------------- state
lab::Json ReservationService::snapshot() {
  std::lock_guard<std::mutex> lock(mutex_);

  lab::Json inventory = lab::Json::array();
  for (const auto& entry : inventory_) {
    lab::Json row = lab::Json::object();
    row.set("sku", lab::Json(entry.first));
    row.set("onHand", lab::Json(entry.second.first));
    row.set("reserved", lab::Json(entry.second.second));
    inventory.push(row);
  }

  std::vector<Reservation> ordered = reservations_;
  std::stable_sort(ordered.begin(), ordered.end(),
                   [](const Reservation& a, const Reservation& b) { return a.id < b.id; });
  lab::Json reservations = lab::Json::array();
  for (const auto& record : ordered) {
    lab::Json row = lab::Json::object();
    row.set("id", lab::Json(record.id));
    row.set("sku", lab::Json(record.sku));
    row.set("qty", lab::Json(record.qty));
    row.set("createdAt", lab::Json(record.created_at));
    reservations.push(row);
  }

  lab::Json quarantined = lab::Json::array();
  for (long long index : quarantined_) quarantined.push(lab::Json(index));

  lab::Json counters = lab::Json::object();
  counters.set("accepted", lab::Json(accepted_));
  counters.set("rejected", lab::Json(rejected_));
  counters.set("replayed", lab::Json(replayed_));

  lab::Json out = lab::Json::object();
  out.set("inventory", inventory);
  out.set("reservations", reservations);
  out.set("quarantined", quarantined);
  out.set("counters", counters);
  return out;
}

// --------------------------------------------------------------------- helpers
long long ReservationService::committed(const std::string& sku, const std::vector<Reservation>& records) const {
  long long total = 0;
  for (const auto& record : records)
    if (record.sku == sku) total += record.qty;
  return total;
}

std::string ReservationService::next_id() {
  for (;;) {
    auto_ += 1;
    const std::string candidate = "auto-" + std::to_string(auto_);
    bool taken = false;
    for (const auto& record : reservations_) taken = taken || record.id == candidate;
    if (!taken) return candidate;
  }
}
