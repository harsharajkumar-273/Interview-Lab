// Harness entry point: translate ops to the service, nothing else.
#include "harness_api.h"

#include <memory>
#include <stdexcept>
#include <string>

#include "comment_service.h"

namespace {

std::unique_ptr<CommentService> service = std::make_unique<CommentService>();

}  // namespace

namespace lab {

Json dispatch(const std::string& op, const Json& args) {
  if (op == "_reset") {
    service = std::make_unique<CommentService>();
    Json out = Json::object();
    out.set("ok", Json(true));
    return out;
  }

  if (op == "add_comment") {
    return service->add_comment(args["postId"], args["authorId"], args["body"], args["parentId"]);
  }

  if (op == "list_comments") return service->list_comments(args["postId"], args["limit"], args["cursor"]);

  if (op == "delete_comment") return service->delete_comment(args["commentId"]);

  if (op == "_state") return service->state(args["postId"]);

  if (op == "_audit") return service->audit();

  throw std::invalid_argument("unknown op: " + op);
}

}  // namespace lab
