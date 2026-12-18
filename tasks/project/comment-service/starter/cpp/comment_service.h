// Comment service - YOUR IMPLEMENTATION GOES HERE.
//
// Read spec.md for the full contract. `adapter.cpp` talks to this class; you may
// restructure it (add files) as long as `lab::dispatch` keeps working.
//
// Questions worth answering in a comment (and out loud) before you code:
//   1. How do you model one level of replies so that listing is a single pass?
//   2. What is a cursor a position *in*, and why does that survive inserts and
//      deletes?
//   3. What exactly happens to a comment with replies when it is deleted, and to
//      its last reply?
//   4. Which pieces of shared state must move together under one mutex?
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
  // Suggested shape: a post record holding its top-level comments in creation
  // order, plus a global index from comment id to the node it names, because
  // delete_comment only receives an id. Add the members you need.
  mutable std::mutex mutex_;
  long long next_id_ = 0;
  long long adds_ = 0;
  long long deletes_ = 0;
  long long lists_ = 0;
};
