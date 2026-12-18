// Harness entry point: translate ops to the limiter, nothing else.
#include "harness_api.h"

#include <memory>
#include <stdexcept>
#include <string>

#include "rate_limiter.h"

namespace {

std::unique_ptr<RateLimiter> limiter = std::make_unique<RateLimiter>();

}  // namespace

namespace lab {

Json dispatch(const std::string& op, const Json& args) {
  if (op == "_reset") {
    limiter = std::make_unique<RateLimiter>();
    Json out = Json::object();
    out.set("ok", Json(true));
    return out;
  }

  if (op == "configure") return limiter->configure(args["key"], args["capacity"], args["refillPerSecond"]);

  if (op == "acquire") return limiter->acquire(args["key"], args.has("tokens") ? args["tokens"] : Json(1LL));

  if (op == "advance_clock") return limiter->advance_clock(args["ms"]);

  if (op == "_state") return limiter->state(args.has("key") ? args["key"] : Json());

  if (op == "_audit") return limiter->audit();

  throw std::invalid_argument("unknown op: " + op);
}

}  // namespace lab
