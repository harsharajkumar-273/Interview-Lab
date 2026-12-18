// Harness entry point: translate ops to the series, nothing else.
#include "harness_api.h"

#include <memory>
#include <stdexcept>
#include <string>

#include "sliding_window.h"

namespace {

std::unique_ptr<SlidingWindow> series = std::make_unique<SlidingWindow>();

}  // namespace

namespace lab {

Json dispatch(const std::string& op, const Json& args) {
  if (op == "_reset") {
    series = std::make_unique<SlidingWindow>();
    Json out = Json::object();
    out.set("ok", Json(true));
    return out;
  }

  if (op == "init") return series->init(args["values"]);

  if (op == "max_window") return series->max_window(args["size"]);

  if (op == "max_at") return series->max_at(args["index"], args["size"]);

  if (op == "_state") return series->state();

  throw std::invalid_argument("unknown op: " + op);
}

}  // namespace lab
