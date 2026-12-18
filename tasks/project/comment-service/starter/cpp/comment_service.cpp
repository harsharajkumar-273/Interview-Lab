#include "comment_service.h"

#include <stdexcept>

// TODO: implement every method below. Suggested order: text/body/id validation
// helpers, the post + index data structures, add_comment, delete_comment, then
// list_comments and state.

lab::Json CommentService::add_comment(const lab::Json& raw_post_id, const lab::Json& raw_author_id,
                                      const lab::Json& raw_body, const lab::Json& raw_parent_id) {
  // TODO: validate the trimmed body (1..kMaxBodyLength), postId, authorId and
  //       parentId (an existing top-level comment on this post, not removed),
  //       then allocate the id and mutate under the mutex.
  throw std::logic_error("add_comment is not implemented yet");
}

lab::Json CommentService::delete_comment(const lab::Json& raw_comment_id) {
  // TODO: an unknown id throws naming commentId; a repeat delete succeeds and
  //       changes nothing.
  throw std::logic_error("delete_comment is not implemented yet");
}

lab::Json CommentService::list_comments(const lab::Json& raw_post_id, const lab::Json& raw_limit,
                                        const lab::Json& raw_cursor) {
  // TODO: validate limit (1..kMaxPageSize) and cursor, then return the top-level
  //       comments created after the cursor, oldest first, with their replies.
  throw std::logic_error("list_comments is not implemented yet");
}

lab::Json CommentService::state(const lab::Json& post_id) {
  // TODO: {postId, comments, topLevel, replies, deleted, visible}, where
  //       comments == topLevel + replies and visible == topLevel + deleted.
  throw std::logic_error("state is not implemented yet");
}

lab::Json CommentService::audit() const {
  // TODO: {adds, deletes, lists, distinctIds}.
  throw std::logic_error("audit is not implemented yet");
}
