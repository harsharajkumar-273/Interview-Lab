/**
 * Reference solution - thread-safe comment and reply service (JS).
 *
 * Design notes worth saying out loud:
 *   - threads are one level deep: a reply knows its parent, a parent only keeps
 *     "my replies", so listing is a single pass;
 *   - ids are the creation number as a decimal string, allocated from one
 *     counter, so two adds can never share an id and an id is never reused;
 *   - pagination is positional ("everything created after this id"), which is
 *     what makes it survive inserts and deletes mid-walk;
 *   - delete is a soft delete with one rule: a thread survives exactly as long
 *     as it still has something to read;
 *   - every mutation of shared state happens in one synchronous block with no
 *     `await` inside it, so Node cannot interleave two adds (the harness note
 *     says the promise-driven concurrency case degenerates to sequential calls
 *     for a synchronous dispatch; the invariant it asserts is still exact).
 */

export const MAX_BODY_LENGTH = 500;
export const MAX_PAGE_SIZE = 100;

function requireText(value, message) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(message);
  return value;
}

function requireBody(value) {
  if (typeof value !== 'string') {
    throw new Error(`add_comment.body must be a string of at most ${MAX_BODY_LENGTH} characters`);
  }
  const text = value.trim();
  if (!text || text.length > MAX_BODY_LENGTH) {
    throw new Error(`add_comment.body must be between 1 and ${MAX_BODY_LENGTH} characters after trimming`);
  }
  return text;
}

function requireLimit(value) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > MAX_PAGE_SIZE) {
    throw new Error(`list_comments.limit must be an integer between 1 and ${MAX_PAGE_SIZE}`);
  }
  return value;
}

function requireCursor(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!/^[0-9]+$/.test(text) || Number(text) < 1) {
    throw new Error('list_comments.cursor must be a commentId returned by a previous page');
  }
  return Number(text);
}

function parseId(value, message) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!/^[0-9]+$/.test(text)) throw new Error(message);
  return Number(text);
}

export class CommentService {
  constructor() {
    this.posts = new Map(); // postId -> { items: [], topLevel: Map<number, comment> }
    this.index = new Map(); // commentId -> { post, parent, node }
    this.nextId = 0;
    this.ids = new Set();
    this.adds = 0;
    this.deletes = 0;
    this.lists = 0;
  }

  // -------------------------------------------------------------------- write
  addComment(postId, authorId, body, parentId = null) {
    const postKey = requireText(postId, 'add_comment.postId must be a non-empty string');
    const authorKey = requireText(authorId, 'add_comment.authorId must be a non-empty string');
    const text = requireBody(body);
    const parentKey = parentId === null || parentId === undefined
      ? null
      : requireText(parentId, 'add_comment.parentId must be an empty-free comment id');

    let parent = null;
    if (parentKey !== null) {
      const existing = this.posts.get(postKey);
      if (existing) {
        try {
          parent = existing.topLevel.get(parseId(parentKey, 'parentId must be a comment id')) ?? null;
        } catch {
          parent = null;
        }
      }
      // The parent must exist on this post, be top level, and still be listed.
      if (!parent || parent.removed) {
        throw new Error(`add_comment.parentId does not name a comment on post ${postKey}: ${parentKey}`);
      }
    }

    this.nextId += 1;
    const cid = this.nextId;
    this.ids.add(cid);
    this.adds += 1;

    let post = this.posts.get(postKey);
    if (!post) {
      post = { items: [], topLevel: new Map() };
      this.posts.set(postKey, post);
    }

    if (parent) {
      const reply = { cid, authorId: authorKey, body: text, removed: false };
      parent.replies.push(reply);
      this.index.set(cid, { post, parent, node: reply });
    } else {
      const comment = { cid, authorId: authorKey, body: text, deleted: false, removed: false, replies: [] };
      post.items.push(comment);
      post.topLevel.set(cid, comment);
      this.index.set(cid, { post, parent: null, node: comment });
    }
    return { commentId: String(cid) };
  }

  deleteComment(commentId) {
    const raw = requireText(commentId, 'delete_comment.commentId must be a comment id');
    const key = parseId(raw, 'delete_comment.commentId must be a comment id');
    const found = this.index.get(key);
    if (!found) throw new Error(`delete_comment.commentId is unknown: ${raw}`);
    this.deletes += 1;

    const { parent, node } = found;
    if (parent === null) {
      if (node.deleted) return { ok: true }; // idempotent
      node.deleted = true;
      node.body = '';
      // A thread survives only while it still has something to read.
      if (node.replies.length === 0) node.removed = true;
      return { ok: true };
    }

    if (node.removed) return { ok: true }; // idempotent
    node.removed = true;
    parent.replies = parent.replies.filter((reply) => reply !== node);
    if (parent.deleted && parent.replies.length === 0) parent.removed = true;
    return { ok: true };
  }

  // --------------------------------------------------------------------- read
  listComments(postId, limit, cursor = null) {
    const postKey = requireText(postId, 'list_comments.postId must be a non-empty string');
    const pageSize = requireLimit(limit);
    const after = cursor === null || cursor === undefined ? 0 : requireCursor(cursor);

    this.lists += 1;
    const post = this.posts.get(postKey);
    if (!post) return { items: [], nextCursor: null };

    const remaining = post.items.filter((item) => !item.removed && item.cid > after);
    const page = remaining.slice(0, pageSize);
    const nextCursor = remaining.length > pageSize ? String(page[page.length - 1].cid) : null;
    return { items: page.map((item) => this.render(item)), nextCursor };
  }

  // -------------------------------------------------------------- introspection
  state(postId) {
    const post = typeof postId === 'string' ? this.posts.get(postId) : undefined;
    if (!post) {
      return { postId, comments: 0, topLevel: 0, replies: 0, deleted: 0, visible: 0 };
    }
    let liveTopLevel = 0;
    let liveReplies = 0;
    let tombstones = 0;
    for (const item of post.items) {
      if (item.removed) continue;
      if (item.deleted) tombstones += 1;
      else liveTopLevel += 1;
      liveReplies += item.replies.filter((reply) => !reply.removed).length;
    }
    return {
      postId,
      comments: liveTopLevel + liveReplies,
      topLevel: liveTopLevel,
      replies: liveReplies,
      deleted: tombstones,
      visible: liveTopLevel + tombstones,
    };
  }

  audit() {
    return { adds: this.adds, deletes: this.deletes, lists: this.lists, distinctIds: this.ids.size };
  }

  // ------------------------------------------------------------------ helpers
  render(item) {
    return {
      commentId: String(item.cid),
      authorId: item.authorId,
      body: item.body,
      deleted: item.deleted,
      replies: item.replies
        .filter((reply) => !reply.removed)
        .map((reply) => ({ commentId: String(reply.cid), authorId: reply.authorId, body: reply.body })),
    };
  }
}
