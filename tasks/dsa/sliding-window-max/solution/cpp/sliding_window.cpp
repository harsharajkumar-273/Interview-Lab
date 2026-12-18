#include "sliding_window.h"

#include <cmath>
#include <cstddef>
#include <stdexcept>

std::vector<double> SlidingWindow::validated_values(const lab::Json& raw) {
  if (!raw.is_arr()) throw std::invalid_argument("values must be an array of numbers");
  std::vector<double> out;
  out.reserve(raw.items.size());
  for (size_t i = 0; i < raw.items.size(); ++i) {
    const lab::Json& item = raw.items[i];
    if (!item.is_num()) {
      throw std::invalid_argument("values must be an array of numbers, element " + std::to_string(i) + " is not a number");
    }
    const double value = item.as_num();
    if (std::isnan(value) || std::isinf(value)) {
      throw std::invalid_argument("values must be finite numbers, element " + std::to_string(i) + " is not finite");
    }
    out.push_back(value);
  }
  return out;
}

long long SlidingWindow::validated_size(const lab::Json& raw) {
  if (!raw.is_num()) throw std::invalid_argument("size must be a positive integer");
  const double value = raw.as_num();
  if (std::isnan(value) || std::isinf(value) || value != std::floor(value)) {
    throw std::invalid_argument("size must be a whole number");
  }
  if (value < 1) throw std::invalid_argument("size must be >= 1");
  return static_cast<long long>(value);
}

long long SlidingWindow::validated_index(const lab::Json& raw) {
  if (!raw.is_num()) throw std::invalid_argument("index must be an integer");
  const double value = raw.as_num();
  if (std::isnan(value) || std::isinf(value) || value != std::floor(value)) {
    throw std::invalid_argument("index must be a whole number");
  }
  return static_cast<long long>(value);
}

lab::Json SlidingWindow::init(const lab::Json& raw_values) {
  values_ = validated_values(raw_values);
  operations_ = 0;
  lab::Json out = lab::Json::object();
  out.set("length", lab::Json(static_cast<long long>(values_.size())));
  return out;
}

lab::Json SlidingWindow::max_window(const lab::Json& raw_size) {
  const long long width = validated_size(raw_size);
  ++operations_;

  lab::Json maxima = lab::Json::array();
  const long long count = static_cast<long long>(values_.size());
  if (width > count) {
    // No complete window exists; the contract says report nothing.
    lab::Json out = lab::Json::object();
    out.set("maxima", maxima);
    return out;
  }

  std::vector<long long> candidates;
  candidates.reserve(static_cast<size_t>(count));  // index ring: head/tail only move forward
  size_t head = 0;
  size_t tail = 0;
  maxima.items.reserve(static_cast<size_t>(count - width + 1));

  for (long long i = 0; i < count; ++i) {
    const double value = values_[static_cast<size_t>(i)];
    while (tail > head && values_[static_cast<size_t>(candidates[tail - 1])] <= value) {
      --tail;  // dominated: cannot be the maximum while `value` is in the window
    }
    if (tail < candidates.size()) {
      candidates[tail] = i;
    } else {
      candidates.push_back(i);
    }
    ++tail;
    if (candidates[head] <= i - width) ++head;  // fell out of the window
    if (i >= width - 1) maxima.push(lab::Json(values_[static_cast<size_t>(candidates[head])]));
  }

  lab::Json out = lab::Json::object();
  out.set("maxima", maxima);
  return out;
}

lab::Json SlidingWindow::max_at(const lab::Json& raw_index, const lab::Json& raw_size) {
  const long long start = validated_index(raw_index);
  const long long width = validated_size(raw_size);
  ++operations_;

  lab::Json out = lab::Json::object();
  const long long stop = start + width;
  if (start < 0 || stop > static_cast<long long>(values_.size())) {
    out.set("value", lab::Json());  // out of range is a normal answer for a point query
    return out;
  }
  double best = values_[static_cast<size_t>(start)];
  for (long long i = start + 1; i < stop; ++i) {
    if (values_[static_cast<size_t>(i)] > best) best = values_[static_cast<size_t>(i)];
  }
  out.set("value", lab::Json(best));
  return out;
}

lab::Json SlidingWindow::state() const {
  lab::Json out = lab::Json::object();
  out.set("operations", lab::Json(operations_));
  return out;
}
