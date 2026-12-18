// MAANG Interview Lab - generic C++ driver.
//
// Usage: ./driver <cases.json> <solution_dir>
//
// Compiled together with every *.cpp in the candidate's solution directory,
// which must include "harness_api.h" and define
//     lab::Json dispatch(const std::string& op, const lab::Json& args);
// Streams one JSON object per case on stdout.
#include "harness_api.h"

#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdlib>
#include <exception>
#include <fstream>
#include <iostream>
#include <map>
#include <mutex>
#include <set>
#include <sstream>
#include <string>
#include <thread>
#include <vector>

using lab::Json;

namespace {

using Captures = std::map<std::string, Json>;

void emit(const Json& value) {
  std::cout << value.dump() << std::endl;
  std::cout.flush();
}

std::string describe_current_exception() {
  try {
    throw;
  } catch (const std::exception& err) {
    std::string text = std::string("exception: ") + err.what();
    return text.size() > 400 ? text.substr(0, 400) : text;
  } catch (const std::string& err) {
    return "exception: " + err;
  } catch (...) {
    return "unknown exception";
  }
}

std::string shorten(const std::string& text, size_t limit = 280) {
  return text.size() <= limit ? text : text.substr(0, limit) + "...";
}

std::string short_actual(const Json& value) { return shorten(value.dump()); }

Json path_of(const Json& value, const std::string& dotted) {
  if (dotted.empty()) return value;
  Json current = value;
  std::stringstream stream(dotted);
  std::string part;
  while (std::getline(stream, part, '.')) {
    if (current.is_obj()) {
      current = current[part];
    } else if (current.is_arr()) {
      size_t index = static_cast<size_t>(std::strtoull(part.c_str(), nullptr, 10));
      current = current.at(index);
    } else {
      return Json();
    }
  }
  return current;
}

bool type_matches(const std::string& expected, const Json& value) {
  if (expected == "int") return value.is_num() && value.as_num() == std::floor(value.as_num());
  if (expected == "number") return value.is_num();
  if (expected == "bool") return value.type == Json::Type::Bool;
  if (expected == "string") return value.is_str();
  if (expected == "array") return value.is_arr();
  if (expected == "object") return value.is_obj();
  return true;
}

std::string shape_error(const Json& spec, const Json& actual) {
  if (!actual.is_obj()) {
    return "expected an object with fields " + spec.dump() + " but got " + short_actual(actual);
  }
  for (const auto& field : spec.fields) {
    const std::string& key = field.first;
    const Json& rule = field.second;
    if (!actual.has(key)) return "missing field \"" + key + "\" (expected shape: " + spec.dump() + ")";
    const Json& value = actual[key];
    if (rule.has("type") && !type_matches(rule["type"].as_str(), value)) {
      return "field \"" + key + "\" should be " + rule["type"].as_str() + " but is " + short_actual(value);
    }
    if (value.is_num()) {
      if (rule.has("min") && value.as_num() < rule["min"].as_num())
        return "field \"" + key + "\" is below min " + rule["min"].dump();
      if (rule.has("max") && value.as_num() > rule["max"].as_num())
        return "field \"" + key + "\" is above max " + rule["max"].dump();
    }
    if (rule.has("oneOf")) {
      bool matched = false;
      for (const auto& option : rule["oneOf"].items)
        if (lab::json_equal(option, value)) matched = true;
      if (!matched) return "field \"" + key + "\" = " + short_actual(value) + " is not one of " + rule["oneOf"].dump();
    }
    if (rule.has("equals") && !lab::json_equal(rule["equals"], value)) {
      return "field \"" + key + "\" = " + short_actual(value) + " is not " + rule["equals"].dump();
    }
    const long long length = value.is_str() ? static_cast<long long>(value.text.size())
                             : value.is_arr() ? static_cast<long long>(value.items.size())
                             : value.is_obj() ? static_cast<long long>(value.fields.size())
                                              : -1;
    if (rule.has("minLen") && length >= 0 && length < rule.get_int("minLen")) {
      return "field \"" + key + "\" is shorter than " + std::to_string(rule.get_int("minLen"));
    }
    if (rule.has("maxLen") && length >= 0 && length > rule.get_int("maxLen")) {
      return "field \"" + key + "\" is longer than " + std::to_string(rule.get_int("maxLen"));
    }
  }
  return "";
}

// Every assertion present on a case/step must hold; the first failure wins.
std::string check(const Json& testCase, const Json& actual, const Captures& captures) {
  if (testCase.has("expectError")) {
    return "expected an error containing " + testCase["expectError"].as_str() + " but the call succeeded with " +
           short_actual(actual);
  }
  if (testCase.has("expect") && !lab::json_equal(testCase["expect"], actual)) {
    return "expected " + testCase["expect"].dump() + " but got " + short_actual(actual);
  }
  if (testCase.has("expectShape")) {
    std::string message = shape_error(testCase["expectShape"], actual);
    if (!message.empty()) return message;
  }
  if (testCase.has("expectApprox")) {
    const Json& spec = testCase["expectApprox"];
    double target = spec.get_num("value");
    double tolerance = spec.get_num("tolerance", 0.01);
    if (!actual.is_num()) {
      return "expected a number near " + std::to_string(target) + " but got " + short_actual(actual);
    }
    if (std::fabs(actual.as_num() - target) > tolerance) {
      return "expected " + std::to_string(target) + " +/- " + std::to_string(tolerance) + " but got " +
             std::to_string(actual.as_num());
    }
  }
  if (testCase.has("expectSameAs")) {
    const Json& raw = testCase["expectSameAs"];
    const std::string name = raw.is_obj() ? (raw.has("name") ? raw.get_str("name") : raw.get_str("as")) : raw.as_str();
    const std::string dotted = raw.is_obj() ? raw.get_str("path", "") : std::string();
    auto found = captures.find(name);
    if (found == captures.end()) return "internal: no capture named " + name;
    Json observed = path_of(actual, dotted);
    if (!lab::json_equal(found->second, observed)) {
      return "expected the same value as \"" + name + "\" (" + short_actual(found->second) + ") but got " +
             short_actual(observed);
    }
  }
  if (testCase.has("expectDifferentFrom")) {
    const Json& raw = testCase["expectDifferentFrom"];
    const std::string name = raw.is_obj() ? (raw.has("name") ? raw.get_str("name") : raw.get_str("as")) : raw.as_str();
    const std::string dotted = raw.is_obj() ? raw.get_str("path", "") : std::string();
    auto found = captures.find(name);
    if (found == captures.end()) return "internal: no capture named " + name;
    Json observed = path_of(actual, dotted);
    if (lab::json_equal(found->second, observed)) {
      return "expected a different value from \"" + name + "\" but got the same " + short_actual(observed);
    }
  }
  if (testCase.has("expectContains")) {
    std::string needle = testCase["expectContains"].as_str();
    if (actual.dump().find(needle) == std::string::npos) {
      return "expected result to contain \"" + needle + "\" but got " + short_actual(actual);
    }
  }
  if (testCase.has("expectAny")) {
    bool matched = false;
    for (const auto& option : testCase["expectAny"].items)
      if (lab::json_equal(option, actual)) matched = true;
    if (!matched) return "expected one of " + testCase["expectAny"].dump() + " but got " + short_actual(actual);
  }
  if (testCase.has("expectTrue")) {
    bool truthy = !actual.is_null() && !(actual.type == Json::Type::Bool && !actual.boolean);
    if (!truthy) return "expected a truthy value but got " + short_actual(actual);
  }
  return "";
}

struct StepResult {
  bool ok = true;
  bool error = false;
  std::string message;
  Json actual;
};

StepResult run_step(const Json& step, Captures& captures) {
  StepResult result;
  if (!step.has("op")) return result;
  std::string op = step.get_str("op");
  Json args = step.has("args") ? step["args"] : Json::object();
  Json actual;
  try {
    actual = lab::dispatch(op, args);
  } catch (...) {
    std::string text = describe_current_exception();
    std::string expected = step.get_str("expectError", "");
    if (!expected.empty() && (expected == "*" || text.find(expected) != std::string::npos)) {
      result.message = "raised as expected: " + text;
      return result;
    }
    result.ok = false;
    result.error = true;
    result.message = "unexpected exception -> " + text;
    return result;
  }
  std::string failure = check(step, actual, captures);
  if (!failure.empty()) {
    result.ok = false;
    result.message = failure;
    result.actual = actual;
    return result;
  }
  if (step.has("capture")) {
    const Json& capture = step["capture"];
    std::string name = capture.is_obj() ? capture.get_str("as") : capture.as_str();
    std::string dotted = capture.is_obj() ? capture.get_str("path", "") : "";
    captures[name] = path_of(actual, dotted);
  }
  return result;
}

void reset_solution() {
  try {
    lab::dispatch("_reset", Json::object());
  } catch (...) {
    // _reset is optional
  }
}

Json substitute(const Json& value, int index) {
  if (value.is_str()) {
    std::string text = value.text;
    const std::string token = "{i}";
    size_t position = text.find(token);
    while (position != std::string::npos) {
      text.replace(position, token.size(), std::to_string(index));
      position = text.find(token, position + 1);
    }
    return Json(text);
  }
  if (value.is_arr()) {
    Json out = Json::array();
    for (const auto& item : value.items) out.push(substitute(item, index));
    return out;
  }
  if (value.is_obj()) {
    Json out = Json::object();
    for (const auto& field : value.fields) out.set(field.first, substitute(field.second, index));
    return out;
  }
  return value;
}

std::string run_aggregate(const Json& testCase) {
  int count = static_cast<int>(testCase.get_int("count", 1000));
  std::string op = testCase.get_str("op");
  Json args = testCase.has("args") ? testCase["args"] : Json::object();
  std::vector<Json> samples;
  samples.reserve(static_cast<size_t>(count));
  for (int i = 0; i < count; i++) {
    try {
      samples.push_back(lab::dispatch(op, substitute(args, i)));
    } catch (...) {
      return "call " + std::to_string(i) + " raised " + describe_current_exception();
    }
  }

  const Json& assertions = testCase["assert"];
  for (const auto& assertion : assertions.items) {
    std::string dotted = assertion.get_str("path", "");
    std::vector<Json> values;
    values.reserve(samples.size());
    for (const auto& sample : samples) values.push_back(path_of(sample, dotted));

    if (assertion.has("rate")) {
      double target = assertion.get_num("rate");
      double tolerance = assertion.get_num("tolerance", 0.02);
      size_t truthy = 0;
      for (const auto& value : values) {
        bool isTruthy = !value.is_null() && !(value.type == Json::Type::Bool && !value.boolean);
        if (isTruthy) truthy++;
      }
      double observed = static_cast<double>(truthy) / static_cast<double>(values.size());
      if (std::fabs(observed - target) > tolerance) {
        char buffer[256];
        std::snprintf(buffer, sizeof(buffer), "%s rate over %d calls was %.4f, expected %.2f +/- %.2f",
                      dotted.c_str(), count, observed, target, tolerance);
        return buffer;
      }
    } else if (assertion.has("distribution")) {
      int bins = static_cast<int>(assertion.get_int("bins", 10));
      double tolerance = assertion.get_num("tolerance", 0.05);
      double low = assertion.get_num("min", 0);
      double high = assertion.get_num("max", 100);
      if (bins < 1 || high <= low) {
        return "distribution assertion needs bins >= 1 and max > min; use a rate assertion for constant values";
      }
      double width = (high - low) / bins;
      std::vector<size_t> counts(static_cast<size_t>(bins), 0);
      for (const auto& value : values) {
        if (!value.is_num()) return dotted + " is not numeric: " + short_actual(value);
        double number = value.as_num();
        if (number < low || number > high) {
          char buffer[256];
          std::snprintf(buffer, sizeof(buffer), "%s = %.2f outside declared range [%.0f, %.0f]", dotted.c_str(), number, low, high);
          return buffer;
        }
        size_t bin = static_cast<size_t>((number - low) / width);
        if (bin >= counts.size()) bin = counts.size() - 1;
        counts[bin]++;
      }
      double expected = static_cast<double>(values.size()) / bins;
      for (size_t i = 0; i < counts.size(); i++) {
        if (std::fabs(static_cast<double>(counts[i]) - expected) > expected * tolerance + std::max(2.0, expected * 0.02)) {
          char buffer[320];
          std::snprintf(buffer, sizeof(buffer),
                        "%s distribution is skewed: bin %zu of %d held %zu of %zu samples, expected about %.0f",
                        dotted.c_str(), i, bins, counts[i], values.size(), expected);
          return buffer;
        }
      }
    } else if (assertion.has("distinct")) {
      std::set<std::string> unique;
      for (const auto& value : values) unique.insert(shorten(value.dump(), 200));
      size_t required = static_cast<size_t>(assertion.get_int("distinct"));
      if (unique.size() < required) {
        return dotted + " produced only " + std::to_string(unique.size()) + " distinct values, expected at least " +
               std::to_string(required);
      }
    }
  }
  return "";
}

std::string run_concurrent(const Json& testCase) {
  int threads = static_cast<int>(testCase.get_int("threads", 4));
  int iterations = static_cast<int>(testCase.get_int("iterations", 10));
  std::string op = testCase.get_str("op");
  Json baseArgs = testCase.has("args") ? testCase["args"] : Json::object();
  bool perThread = testCase.get_bool("argsPerThread", false);
  long long timeoutMs = testCase.get_int("timeoutMs", 20000);

  std::atomic<int> ready{0};
  std::atomic<bool> go{false};
  std::atomic<long long> finished{0};
  std::mutex errorMutex;
  std::vector<std::string> errors;
  std::vector<std::thread> workers;
  workers.reserve(static_cast<size_t>(threads));

  for (int t = 0; t < threads; t++) {
    workers.emplace_back([&, t]() {
      ready.fetch_add(1);
      while (!go.load()) std::this_thread::yield();
      for (int i = 0; i < iterations; i++) {
        Json args = baseArgs;
        if (perThread) args.set("thread", Json(static_cast<long long>(t)));
        try {
          lab::dispatch(op, args);
        } catch (...) {
          std::lock_guard<std::mutex> lock(errorMutex);
          if (errors.size() < 5) errors.push_back(describe_current_exception());
        }
      }
      finished.fetch_add(1);
    });
  }

  auto deadline = std::chrono::steady_clock::now() + std::chrono::milliseconds(timeoutMs);
  while (ready.load() < threads && std::chrono::steady_clock::now() < deadline) std::this_thread::yield();
  go.store(true);
  while (finished.load() < threads && std::chrono::steady_clock::now() < deadline) {
    std::this_thread::sleep_for(std::chrono::milliseconds(5));
  }

  if (finished.load() < threads) {
    for (auto& worker : workers) worker.detach();
    return "timeout: workers did not finish within " + std::to_string(timeoutMs) +
           "ms (deadlock or unbounded blocking)";
  }
  for (auto& worker : workers) worker.join();
  if (!errors.empty()) {
    std::string joined;
    for (size_t i = 0; i < errors.size() && i < 3; i++) {
      if (i) joined += " | ";
      joined += errors[i];
    }
    return "exceptions under concurrency: " + joined;
  }
  return "";
}

Json run_case(const Json& testCase) {
  auto startedAt = std::chrono::steady_clock::now();
  reset_solution();
  Captures captures;
  std::string mode = testCase.get_str("mode", "call");
  Json result = Json::object();
  result.set("id", Json(testCase.get_str("id")));
  result.set("status", Json("pass"));

  if (mode == "steps") {
    const Json& steps = testCase["steps"];
    for (size_t i = 0; i < steps.items.size(); i++) {
      StepResult outcome = run_step(steps.items[i], captures);
      if (!outcome.ok) {
        result.set("status", Json("fail"));
        result.set("message",
                   Json("step " + std::to_string(i) + " (" + steps.items[i].get_str("op") + "): " + outcome.message));
        result.set("actual", outcome.actual);
        break;
      }
    }
  } else if (mode == "aggregate") {
    bool setupOk = true;
    const Json& setup = testCase["setup"];
    for (size_t i = 0; i < setup.items.size(); i++) {
      StepResult outcome = run_step(setup.items[i], captures);
      if (!outcome.ok) {
        result.set("status", Json("fail"));
        result.set("message", Json("setup (" + setup.items[i].get_str("op") + "): " + outcome.message));
        setupOk = false;
        break;
      }
    }
    if (setupOk) {
      std::string failure = run_aggregate(testCase);
      if (!failure.empty()) {
        result.set("status", Json("fail"));
        result.set("message", Json(failure));
      }
    }
  } else if (mode == "concurrency") {
    bool setupOk = true;
    for (const auto& step : testCase["setup"].items) {
      StepResult outcome = run_step(step, captures);
      if (!outcome.ok) {
        result.set("status", Json("fail"));
        result.set("message", Json("setup (" + step.get_str("op") + "): " + outcome.message));
        setupOk = false;
        break;
      }
    }
    std::string failure = setupOk ? run_concurrent(testCase) : std::string();
    if (!setupOk) {
      result.set("durationMs", Json(static_cast<long long>(0)));
      return result;
    }
    if (!failure.empty()) {
      result.set("status", Json(failure.rfind("timeout", 0) == 0 ? "timeout" : "fail"));
      result.set("message", Json(failure));
    } else {
      const Json& then = testCase["then"];
      for (size_t i = 0; i < then.items.size(); i++) {
        StepResult outcome = run_step(then.items[i], captures);
        if (!outcome.ok) {
          result.set("status", Json("fail"));
          result.set("message", Json("post-condition step " + std::to_string(i) + ": " + outcome.message));
          result.set("actual", outcome.actual);
          break;
        }
      }
    }
  } else {
    StepResult outcome = run_step(testCase, captures);
    if (!outcome.ok) {
      result.set("status", Json(outcome.error ? "error" : "fail"));
      result.set("message", Json(outcome.message));
      result.set("actual", outcome.actual);
    }
  }

  auto elapsed =
      std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now() - startedAt).count();
  result.set("durationMs", Json(static_cast<long long>(elapsed)));
  return result;
}

}  // namespace

int main(int argc, char** argv) {
  if (argc < 3) {
    std::cerr << "usage: driver <cases.json> <solution_dir>" << std::endl;
    return 2;
  }
  std::ifstream file(argv[1]);
  if (!file.good()) {
    Json error = Json::object();
    error.set("id", Json("_load"));
    error.set("status", Json("compile_error"));
    error.set("message", Json("cannot open cases file"));
    emit(error);
    return 1;
  }
  std::stringstream buffer;
  buffer << file.rdbuf();

  Json spec;
  try {
    spec = Json::parse(buffer.str());
  } catch (const std::exception& err) {
    Json error = Json::object();
    error.set("id", Json("_load"));
    error.set("status", Json("compile_error"));
    error.set("message", Json(std::string("invalid cases JSON: ") + err.what()));
    emit(error);
    return 1;
  }

  for (const auto& testCase : spec["cases"].items) {
    Json started = Json::object();
    started.set("id", Json(testCase.get_str("id")));
    started.set("status", Json("running"));
    emit(started);
    try {
      emit(run_case(testCase));
    } catch (const std::exception& err) {
      Json failure = Json::object();
      failure.set("id", Json(testCase.get_str("id")));
      failure.set("status", Json("error"));
      failure.set("message", Json(std::string("driver failure: ") + err.what()));
      emit(failure);
    }
  }

  Json done = Json::object();
  done.set("done", Json(true));
  emit(done);
  return 0;
}
