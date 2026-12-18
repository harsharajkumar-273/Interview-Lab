#include "sliding_window.h"

#include <stdexcept>

// TODO: implement every method below. Build return values with
// lab::Json::object() + .set(key, value) and lab::Json::array() + .push(value).
// Whole numbers may be emitted as lab::Json((long long) n) or as a double - the
// dumper prints whole doubles as integers.

std::vector<double> SlidingWindow::validated_values(const lab::Json& raw) {
  // TODO: reject a non-array, a non-numeric element or a non-finite element with
  //       a message containing "values".
  throw std::logic_error("validated_values is not implemented yet");
}

long long SlidingWindow::validated_size(const lab::Json& raw) {
  // TODO: a whole number >= 1, else throw with "size".
  throw std::logic_error("validated_size is not implemented yet");
}

long long SlidingWindow::validated_index(const lab::Json& raw) {
  // TODO: a whole number (negative is allowed here), else throw with "index".
  throw std::logic_error("validated_index is not implemented yet");
}

lab::Json SlidingWindow::init(const lab::Json& raw_values) {
  // TODO: validate, store, reset the counter, report {length}.
  throw std::logic_error("init is not implemented yet");
}

lab::Json SlidingWindow::max_window(const lab::Json& raw_size) {
  // TODO: validate, count the call, one linear pass, report {maxima}. Remember
  //       size > n returns an empty array.
  throw std::logic_error("max_window is not implemented yet");
}

lab::Json SlidingWindow::max_at(const lab::Json& raw_index, const lab::Json& raw_size) {
  // TODO: validate, count the call, and report {value} - null when the window
  //       does not fit inside the series.
  throw std::logic_error("max_at is not implemented yet");
}

lab::Json SlidingWindow::state() const {
  // TODO: report {operations}.
  throw std::logic_error("state is not implemented yet");
}
