#include "top_k_stream.h"

#include <stdexcept>

// TODO: implement every method below. Build return values with
// lab::Json::object() + .set(key, value) and lab::Json::array() + .push(value).
// Integral counters must stay integral: lab::Json((long long) n).

long long TopKStream::validated_count(const lab::Json& raw) {
  // TODO: absent -> 1; otherwise a whole number >= 1, else throw with "count".
  throw std::logic_error("validated_count is not implemented yet");
}

long long TopKStream::validated_k(const lab::Json& raw) {
  // TODO: a whole number >= 0, else throw with "k must be".
  throw std::logic_error("validated_k is not implemented yet");
}

void TopKStream::require_item(const std::string& item) {
  // TODO: reject an empty item with a message containing "item".
  throw std::logic_error("require_item is not implemented yet");
}

lab::Json TopKStream::push(const std::string& item, const lab::Json& raw_count) {
  // TODO: validate first, then accumulate the item's count and the running total.
  throw std::logic_error("push is not implemented yet");
}

lab::Json TopKStream::top(const lab::Json& raw_k) {
  // TODO: total order (count desc, then item asc), take k, report {items: [...]}.
  throw std::logic_error("top is not implemented yet");
}

lab::Json TopKStream::state() const {
  // TODO: report {distinct, total}.
  throw std::logic_error("state is not implemented yet");
}
