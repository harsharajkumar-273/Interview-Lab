// Harness entry point: translate ops to the cache, nothing else.
#include "harness_api.h"

#include <memory>
#include <stdexcept>
#include <string>

#include "lru_cache.h"

namespace {

std::unique_ptr<LruCache> cache = std::make_unique<LruCache>();

}  // namespace

namespace lab {

Json dispatch(const std::string& op, const Json& args) {
  if (op == "_reset") {
    cache = std::make_unique<LruCache>();
    Json out = Json::object();
    out.set("ok", Json(true));
    return out;
  }

  if (op == "configure") {
    if (!args.has("capacity") || !args["capacity"].is_num()) {
      throw std::invalid_argument("capacity must be a non-negative integer");
    }
    return cache->configure(args["capacity"].as_num());
  }

  if (op == "put") return cache->put(args.get_str("key", ""), args["value"]);

  if (op == "get") return cache->get(args.get_str("key", ""));

  if (op == "delete") return cache->erase(args.get_str("key", ""));

  if (op == "_state") return cache->state();

  throw std::invalid_argument("unknown op: " + op);
}

}  // namespace lab
