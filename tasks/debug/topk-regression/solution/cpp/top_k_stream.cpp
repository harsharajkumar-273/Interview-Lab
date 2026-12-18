#include "top_k_stream.h"

#include <algorithm>
#include <cmath>
#include <stdexcept>
#include <utility>
#include <vector>

long long TopKStream::validated_count(const lab::Json& raw) {
  if (raw.is_null()) return 1;  // omitted increment means one occurrence
  if (!raw.is_num()) throw std::invalid_argument("count must be an integer >= 1");
  const double value = raw.as_num();
  if (std::isnan(value) || std::isinf(value) || value != std::floor(value)) {
    throw std::invalid_argument("count must be a whole number");
  }
  if (value < 1) throw std::invalid_argument("count must be >= 1");
  return static_cast<long long>(value);
}

long long TopKStream::validated_k(const lab::Json& raw) {
  if (!raw.is_num()) throw std::invalid_argument("k must be a non-negative integer");
  const double value = raw.as_num();
  if (std::isnan(value) || std::isinf(value) || value != std::floor(value)) {
    throw std::invalid_argument("k must be a whole number");
  }
  if (value < 0) throw std::invalid_argument("k must be >= 0");
  return static_cast<long long>(value);
}

void TopKStream::require_item(const std::string& item) {
  if (item.empty()) throw std::invalid_argument("item must be a non-empty string");
}

lab::Json TopKStream::push(const std::string& item, const lab::Json& raw_count) {
  // Validate before mutating: a rejected push must be a no-op.
  require_item(item);
  const long long increment = validated_count(raw_count);

  long long& current = counts_[item];
  current += increment;
  total_ += increment;

  lab::Json out = lab::Json::object();
  out.set("count", lab::Json(current));
  out.set("distinct", lab::Json(static_cast<long long>(counts_.size())));
  return out;
}

lab::Json TopKStream::top(const lab::Json& raw_k) {
  const long long limit = validated_k(raw_k);

  std::vector<std::pair<std::string, long long>> ordered;
  ordered.reserve(counts_.size());
  for (const auto& entry : counts_) ordered.emplace_back(entry.first, entry.second);

  // count descending, then item ascending: a total order over (count, item).
  std::sort(ordered.begin(), ordered.end(), [](const auto& a, const auto& b) {
    if (a.second != b.second) return a.second > b.second;
    return a.first < b.first;
  });

  lab::Json items = lab::Json::array();
  const size_t take = static_cast<size_t>(std::min<long long>(limit, static_cast<long long>(ordered.size())));
  for (size_t i = 0; i < take; ++i) {
    lab::Json row = lab::Json::object();
    row.set("item", lab::Json(ordered[i].first));
    row.set("count", lab::Json(ordered[i].second));
    items.push(row);
  }

  lab::Json out = lab::Json::object();
  out.set("items", items);
  return out;
}

lab::Json TopKStream::state() const {
  lab::Json out = lab::Json::object();
  out.set("distinct", lab::Json(static_cast<long long>(counts_.size())));
  out.set("total", lab::Json(total_));
  return out;
}
