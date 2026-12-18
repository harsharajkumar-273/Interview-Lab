/**
 * Comment service - YOUR IMPLEMENTATION GOES HERE.
 *
 * Read spec.md for the full contract. `adapter.mjs` talks to this class; you may
 * restructure it (add files, split modules) as long as `dispatch` keeps working.
 *
 * Questions worth answering in a comment (and out loud) before you write code:
 *   1. How do you model one level of replies so listing is a single pass?
 *   2. What is a cursor a position *in*, and why does that survive inserts and
 *      deletes?
 *   3. What exactly happens to a comment with replies when it is deleted, and to
 *      its last reply?
 *   4. Which pieces of shared state must move together?
 */

export const MAX_BODY_LENGTH = 500;
export const MAX_PAGE_SIZE = 100;

export class CommentService {
  constructor() {
    // Suggested shape: postId -> post record, plus a global index from comment
    // id to the node it names (delete_comment only receives an id).
    this.posts = new Map();
    this.index = new Map();
    this.nextId = 0;
    this.ids = new Set();
    this.adds = 0;
    this.deletes = 0;
    this.lists = 0;
  }

  /** Validate and store a comment, or a reply when parentId is given. */
  addComment(postId, authorId, body, parentId = null) {
    // TODO: validate the trimmed body (1..MAX_BODY_LENGTH), postId, authorId and
    //       parentId (existing top-level comment on this post, not removed),
    //       then allocate the id and mutate.
    throw new Error('addComment is not implemented yet');
  }

  /** Soft delete: tombstone, silent removal, or cascade. Idempotent. */
  deleteComment(commentId) {
    // TODO: unknown id throws naming commentId; a repeat delete succeeds and
    //       changes nothing.
    throw new Error('deleteComment is not implemented yet');
  }

  /** Return { items, nextCursor } for one page of a post. */
  listComments(postId, limit, cursor = null) {
    // TODO: validate limit (1..MAX_PAGE_SIZE) and cursor, then return the
    //       top-level comments created after the cursor, oldest first, with
    //       their replies inline.
    throw new Error('listComments is not implemented yet');
  }

  /** Return { postId, comments, topLevel, replies, deleted, visible }. */
  state(postId) {
    // TODO: comments == topLevel + replies and visible == topLevel + deleted.
    throw new Error('state is not implemented yet');
  }

  audit() {
    // TODO: { adds, deletes, lists, distinctIds }.
    throw new Error('audit is not implemented yet');
  }
}
