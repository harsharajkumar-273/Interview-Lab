// Harness entry point: translate ops to the pipeline, nothing else.
#include "harness_api.h"

#include <memory>
#include <string>

#include "dedup_pipeline.h"

namespace {

std::unique_ptr<DedupPipeline> pipeline = std::make_unique<DedupPipeline>();

}  // namespace

namespace lab {

Json dispatch(const std::string& op, const Json& args) {
  if (op == "_reset") {
    pipeline = std::make_unique<DedupPipeline>();
    Json out = Json::object();
    out.set("ok", Json(true));
    return out;
  }

  if (op == "set_hash") return pipeline->set_hash(args["strategy"]);
  if (op == "ingest") return pipeline->ingest(args["id"], args["content"]);
  if (op == "ingest_batch") return pipeline->ingest_batch(args["items"]);
  if (op == "lookup") return pipeline->lookup(args["id"]);
  if (op == "stats") return pipeline->stats();
  if (op == "_audit") return pipeline->audit();

  throw std::invalid_argument("unknown op: " + op);
}

}  // namespace lab
