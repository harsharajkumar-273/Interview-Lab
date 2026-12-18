// Harness entry point: translate ops to the stream, nothing else.
#include "harness_api.h"

#include <memory>
#include <stdexcept>
#include <string>

#include "top_k_stream.h"

namespace {

std::unique_ptr<TopKStream> current_stream = std::make_unique<TopKStream>();

}  // namespace

namespace lab {

Json dispatch(const std::string& op, const Json& args) {
  if (op == "_reset") {
    current_stream = std::make_unique<TopKStream>();
    Json out = Json::object();
    out.set("ok", Json(true));
    return out;
  }

  if (op == "push") return current_stream->push(args.get_str("item", ""), args["count"]);

  if (op == "top") return current_stream->top(args["k"]);

  if (op == "_state") return current_stream->state();

  throw std::invalid_argument("unknown op: " + op);
}

}  // namespace lab
