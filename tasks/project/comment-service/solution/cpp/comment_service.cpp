#include "comment_service.h"

#include <algorithm>
#include <cctype>
#include <cmath>
#include <stdexcept>
#include <string>

namespace {

std::string require_text(const lab::Json& value, const std::string& message) {
  if (!value.is_str() || value.text.find_first_not_of(" \t\r\n") == std::string::npos) {
    throw std::invalid_argument(message);
  }
  return value.text;
}

std::string require_body(const lab::Json& value) {
  if (!value.is_str()) {
    throw std::invalid_argument("add_comment.body must be a string of at most 500 characters");
  }
  const std::string& raw = value.text;
  const std::size_t first = raw.find_first_not_of(" \t\r\n");
  if (first == std::string::npos) {
    throw std::invalid_argument("add_comment.body must be between 1 and 500 characters after trimming");
  }
  const std::size_t last = raw.find_last_not_of(" \t\r\n");
  const std::string trimmed = raw.substr(first, last - first + 1);
  if (trimmed.size() > 500) {
    throw std::invalid_argument("add_comment.body must be between 1 and 500 characters after trimming");
  }
  return trimmed;
}

long long parse_id(const lab::Json& value, const std::string& message) {
  if (!value.is_str()) throw std::invalid_argument(message);
  const std::string& text = value.text;
  if (text.empty() || text.size() > 18) throw std::invalid_argument(message);
  for (char c : text) {
    if (!std::isdigit(static_cast<unsigned char>(c))) throw std::invalid_argument(message);
  }
  return std::stoll(text);
}

long long require_limit(const lab::Json& value) {
  const std::string message = "list_comments.limit must be an integer between 1 and 100";
  if (!value.is_num() || std::isnan(value.number) || std::isinf(value.number)) throw std::invalid_argument(message);
  if (value.number != std::floor(value.number) || value.number < 1 || value.number > 100) {
    throw std::invalid_argument(message);
  }
  return static_cast<long long>(value.number);
}

long long require_cursor(const lab::Json& value) {
  const std::string message = "list_comments.cursor must be a commentId returned by a previous page";
  const long long position = parse_id(value, message);
  if (position < 1) throw std::invalid_argument(message);
  return position;
}

}  // namespace

lab::Json CommentService::add_comment(const lab::Json& raw_post_id, const lab::Json& raw_author_id,
                                      const lab::Json& raw_body, const lab::Json& raw_parent_id) {
  const std::string post_key = require_text(raw_post_id, "add_comment.postId must be a non-empty string");
  const std::string author_key = require_text(raw_author_id, "add_comment.authorId must be a non-empty string");
  const std::string text = require_body(raw_body);
  const bool has_parent = !raw_parent_id.is_null();
  std::string parent_key;
  if (has_parent) parent_key = require_text(raw_parent_id, "add_comment.parentId must be a comment id");

  std::lock_guard<std::mutex> lock(mutex_);

  long long parent_cid = -1;
  if (has_parent) {
    long long candidate = -1;
    try {
      candidate = parse_id(raw_parent_id, "parentId must be a comment id");
    } catch (const std::invalid_argument&) {
      candidate = -1;
    }
    auto post = posts_.find(post_key);
    if (post != posts_.end() && candidate >= 0) {
      auto slot = post->second.top_level.find(candidate);
      // The parent must exist on this post, be top level, and still be listed.
      if (slot != post->second.top_level.end() && !post->second.items[slot->second].removed) parent_cid = candidate;
    }
    if (parent_cid < 0) {
      throw std::invalid_argument("add_comment.parentId does not name a comment on post " + post_key + ": " +
                                  parent_key);
    }
  }

  next_id_ += 1;
  const long long cid = next_id_;
  adds_ += 1;

  Post& post = posts_[post_key];
  if (parent_cid >= 0) {
    Comment& parent = post.items[post.top_level[parent_cid]];
    Reply reply;
    reply.cid = cid;
    reply.author_id = author_key;
    reply.body = text;
    parent.replies.push_back(std::move(reply));
    index_[cid] = Entry{post_key, parent_cid, true};
  } else {
    Comment comment;
    comment.cid = cid;
    comment.author_id = author_key;
    comment.body = text;
    post.items.push_back(std::move(comment));
    post.top_level[cid] = post.items.size() - 1;
    index_[cid] = Entry{post_key, -1, false};
  }

  lab::Json out = lab::Json::object();
  out.set("commentId", lab::Json(std::to_string(cid)));
  return out;
}

lab::Json CommentService::delete_comment(const lab::Json& raw_comment_id) {
  const std::string raw = require_text(raw_comment_id, "delete_comment.commentId must be a comment id");

  long long cid = -1;
  try {
    cid = parse_id(raw_comment_id, "delete_comment.commentId must be a comment id");
  } catch (const std::invalid_argument&) {
    cid = -1;
  }

  std::lock_guard<std::mutex> lock(mutex_);
  auto found = cid >= 0 ? index_.find(cid) : index_.end();
  if (found == index_.end()) throw std::invalid_argument("delete_comment.commentId is unknown: " + raw);
  deletes_ += 1;

  const Entry entry = found->second;
  Post& post = posts_[entry.post_id];
  lab::Json out = lab::Json::object();
  out.set("ok", lab::Json(true));

  if (!entry.is_reply) {
    Comment& comment = post.items[post.top_level[cid]];
    if (comment.deleted) return out;  // idempotent
    comment.deleted = true;
    comment.body.clear();
    // A thread survives only while it still has something to read.
    if (comment.replies.empty()) comment.removed = true;
    return out;
  }

  Comment& parent = post.items[post.top_level[entry.parent_cid]];
  bool live = false;
  for (auto& reply : parent.replies) {
    if (reply.cid != cid) continue;
    if (reply.removed) return out;  // idempotent
    reply.removed = true;
    live = true;
    break;
  }
  if (!live) return out;  // already removed by an earlier delete
  parent.replies.erase(std::remove_if(parent.replies.begin(), parent.replies.end(),
                                      [](const Reply& reply) { return reply.removed; }),
                       parent.replies.end());
  if (parent.deleted && parent.replies.empty()) parent.removed = true;
  return out;
}

lab::Json CommentService::list_comments(const lab::Json& raw_post_id, const lab::Json& raw_limit,
                                        const lab::Json& raw_cursor) {
  const std::string post_key = require_text(raw_post_id, "list_comments.postId must be a non-empty string");
  const long long page_size = require_limit(raw_limit);
  const long long after = raw_cursor.is_null() ? 0 : require_cursor(raw_cursor);

  std::lock_guard<std::mutex> lock(mutex_);
  lists_ += 1;

  lab::Json items = lab::Json::array();
  lab::Json out = lab::Json::object();
  auto post = posts_.find(post_key);
  if (post == posts_.end()) {
    out.set("items", items);
    out.set("nextCursor", lab::Json());
    return out;
  }

  std::vector<const Comment*> remaining;
  for (const auto& comment : post->second.items) {
    if (!comment.removed && comment.cid > after) remaining.push_back(&comment);
  }
  const std::size_t take = std::min(static_cast<std::size_t>(page_size), remaining.size());
  for (std::size_t i = 0; i < take; i++) items.push(render(*remaining[i]));

  out.set("items", items);
  if (remaining.size() > static_cast<std::size_t>(page_size)) {
    out.set("nextCursor", lab::Json(std::to_string(remaining[static_cast<std::size_t>(page_size) - 1]->cid)));
  } else {
    out.set("nextCursor", lab::Json());
  }
  return out;
}

lab::Json CommentService::state(const lab::Json& post_id) {
  std::lock_guard<std::mutex> lock(mutex_);
  lab::Json out = lab::Json::object();
  out.set("postId", post_id.is_null() ? lab::Json() : lab::Json(post_id.as_str()));

  auto post = post_id.is_null() ? posts_.end() : posts_.find(post_id.as_str());
  if (post == posts_.end()) {
    out.set("comments", lab::Json(0));
    out.set("topLevel", lab::Json(0));
    out.set("replies", lab::Json(0));
    out.set("deleted", lab::Json(0));
    out.set("visible", lab::Json(0));
    return out;
  }

  long long live_top_level = 0;
  long long live_replies = 0;
  long long tombstones = 0;
  for (const auto& comment : post->second.items) {
    if (comment.removed) continue;
    if (comment.deleted) {
      tombstones += 1;
    } else {
      live_top_level += 1;
    }
    for (const auto& reply : comment.replies) {
      if (!reply.removed) live_replies += 1;
    }
  }

  out.set("comments", lab::Json(live_top_level + live_replies));
  out.set("topLevel", lab::Json(live_top_level));
  out.set("replies", lab::Json(live_replies));
  out.set("deleted", lab::Json(tombstones));
  out.set("visible", lab::Json(live_top_level + tombstones));
  return out;
}

lab::Json CommentService::audit() const {
  std::lock_guard<std::mutex> lock(mutex_);
  lab::Json out = lab::Json::object();
  out.set("adds", lab::Json(adds_));
  out.set("deletes", lab::Json(deletes_));
  out.set("lists", lab::Json(lists_));
  out.set("distinctIds", lab::Json(static_cast<long long>(index_.size())));
  return out;
}

lab::Json CommentService::render(const Comment& item) const {
  lab::Json replies = lab::Json::array();
  for (const auto& reply : item.replies) {
    if (reply.removed) continue;
    lab::Json entry = lab::Json::object();
    entry.set("commentId", lab::Json(std::to_string(reply.cid)));
    entry.set("authorId", lab::Json(reply.author_id));
    entry.set("body", lab::Json(reply.body));
    replies.push(entry);
  }
  lab::Json out = lab::Json::object();
  out.set("commentId", lab::Json(std::to_string(item.cid)));
  out.set("authorId", lab::Json(item.author_id));
  out.set("body", lab::Json(item.body));
  out.set("deleted", lab::Json(item.deleted));
  out.set("replies", replies);
  return out;
}
