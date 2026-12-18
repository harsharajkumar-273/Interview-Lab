// Reference solution - thread-safe comment and reply service (C++).
//
// Design notes worth saying out loud:
//   * threads are one level deep: a reply knows its parent, a parent only keeps
//     "my replies", so listing is a single pass;
//   * ids are the creation number as a decimal string, allocated from one counter
//     under the same mutex as the post lists, so two concurrent adds can never
//     share an id and an id is never reused;
//   * pagination is positional ("everything created after this id"), which is what
//     makes it survive inserts and deletes mid-walk;
//   * delete is a soft delete with one rule: a thread survives exactly as long as
//     it still has something to read;
//   * mutations of shared state happen under the mutex; validation happens before
//     any mutation, so a rejected call leaves nothing behind.
#pragma once

#include <mutex>
#include <string>
#include <unordered_map>
#include <vector>

#include "json.hpp"

class CommentService {
 public:
  static constexpr std::size_t kMaxBodyLength = 500;
  static constexpr long long kMaxPageSize = 100;

  lab::Json add_comment(const lab::Json& raw_post_id, const lab::Json& raw_author_id, const lab::Json& raw_body,
                        const lab::Json& raw_parent_id);
  lab::Json delete_comment(const lab::Json& raw_comment_id);
  lab::Json list_comments(const lab::Json& raw_post_id, const lab::Json& raw_limit, const lab::Json& raw_cursor);
  lab::Json state(const lab::Json& post_id);
  lab::Json audit() const;

 private:
  struct Reply {
    long long cid = 0;
    std::string author_id;
    std::string body;
    bool removed = false;
  };

  struct Comment {
    long long cid = 0;
    std::string author_id;
    std::string body;
    bool deleted = false;
    bool removed = false;
    std::vector<Reply> replies;
  };

  struct Post {
    std::vector<Comment> items;  // listing order == creation order
    std::unordered_map<long long, std::size_t> top_level;  // cid -> index in items
  };

  lab::Json render(const Comment& item) const;

  mutable std::mutex mutex_;
  std::unordered_map<std::string, Post> posts_;
  // Global index so delete_comment(id) finds top-level comments and replies alike.
  struct Entry {
    std::string post_id;
    long long parent_cid = -1;  // -1 for a top-level comment
    bool is_reply = false;
  };
  std::unordered_map<long long, Entry> index_;
  long long next_id_ = 0;
  long long adds_ = 0;
  long long deletes_ = 0;
  long long lists_ = 0;
};
