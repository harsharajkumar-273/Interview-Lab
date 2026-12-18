"""Reference solution - thread-safe comment and reply service (Python).

Design notes an interviewer would want to hear out loud:

  * Threads are one level deep. A reply knows its parent; a parent never knows
    more than "my replies", which keeps the write path cheap and the read path a
    single pass.
  * Ids are the creation number as a decimal string. They come from one counter
    guarded by the same lock as the post list, so two concurrent adds can never
    receive the same id, and an id is never reused after a delete.
  * Pagination is positional: "everything created after this id". Comments
    created later always have higher ids, so they can never shift a page a
    client is already on, and deleting the item a cursor points at does not
    disturb the next page.
  * Delete is a soft delete with one rule: a thread survives exactly as long as
    it still has something to read. A comment with replies becomes an empty
    tombstone; a comment with nothing left under it disappears - including a
    tombstone whose last reply was just deleted.
  * Read-modify-write on shared state (counter, post list, counters) happens
    inside one lock. Validation happens before it, so a rejected call cannot
    leave a half-written record behind.
"""
from __future__ import annotations

import threading
from typing import Any

MAX_BODY_LENGTH = 500
MAX_PAGE_SIZE = 100


class _Reply:
    __slots__ = ("cid", "author_id", "body", "removed")

    def __init__(self, cid: int, author_id: str, body: str) -> None:
        self.cid = cid
        self.author_id = author_id
        self.body = body
        self.removed = False


class _Comment:
    """A top-level comment, plus whatever replies are still attached to it."""

    __slots__ = ("cid", "author_id", "body", "deleted", "removed", "replies")

    def __init__(self, cid: int, author_id: str, body: str) -> None:
        self.cid = cid
        self.author_id = author_id
        self.body = body
        self.deleted = False
        self.removed = False
        self.replies: list[_Reply] = []


class _Post:
    __slots__ = ("items", "top_level")

    def __init__(self) -> None:
        self.items: list[_Comment] = []  # listing order == creation order
        self.top_level: dict[int, _Comment] = {}


class CommentService:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._posts: dict[str, _Post] = {}
        # One global index so delete_comment(commentId) finds top-level comments
        # and replies alike: id -> (post, parent or None, node).
        self._index: dict[int, tuple[_Post, _Comment | None, Any]] = {}
        self._next_id = 0
        self._ids: set[int] = set()
        self._adds = 0
        self._deletes = 0
        self._lists = 0

    # -------------------------------------------------------------------- write
    def add_comment(self, post_id: Any, author_id: Any, body: Any, parent_id: Any = None) -> dict[str, str]:
        post_key = _require_text(post_id, "add_comment.postId must be a non-empty string")
        author_key = _require_text(author_id, "add_comment.authorId must be a non-empty string")
        text = _require_body(body)
        parent_key = None
        if parent_id is not None:
            parent_key = _require_text(parent_id, "add_comment.parentId must be a non-empty string")

        with self._lock:
            parent: _Comment | None = None
            if parent_key is not None:
                post = self._posts.get(post_key)
                if post is not None:
                    try:
                        parent = post.top_level.get(_parse_id(parent_key))
                    except ValueError:
                        parent = None
                # The parent must exist on this post, be top level, and still be
                # in the listing (a removed comment cannot grow its thread).
                if parent is None or parent.removed:
                    raise ValueError(f"add_comment.parentId does not name a comment on post {post_key!r}: {parent_key}")

            self._next_id += 1
            cid = self._next_id
            self._ids.add(cid)
            self._adds += 1

            post = self._posts.get(post_key)
            if post is None:
                post = _Post()
                self._posts[post_key] = post

            if parent is None:
                comment = _Comment(cid, author_key, text)
                post.items.append(comment)
                post.top_level[cid] = comment
                self._index[cid] = (post, None, comment)
            else:
                reply = _Reply(cid, author_key, text)
                parent.replies.append(reply)
                self._index[cid] = (post, parent, reply)

            return {"commentId": str(cid)}

    def delete_comment(self, comment_id: Any) -> dict[str, bool]:
        raw = _require_text(comment_id, "delete_comment.commentId must be a non-empty string")

        with self._lock:
            found = self._index.get(_parse_id(raw))
            if found is None:
                raise ValueError(f"delete_comment.commentId is unknown: {raw}")
            post, parent, node = found
            self._deletes += 1

            if isinstance(node, _Comment):
                if node.deleted:
                    return {"ok": True}  # idempotent: already a tombstone or gone
                node.deleted = True
                node.body = ""
                # A thread survives only while it still has something to read.
                if not node.replies:
                    node.removed = True
                return {"ok": True}

            if node.removed:
                return {"ok": True}  # idempotent
            node.removed = True
            if parent is None:  # unreachable: replies are always indexed with their parent
                return {"ok": True}
            parent.replies = [reply for reply in parent.replies if reply is not node]
            if parent.deleted and not parent.replies:
                parent.removed = True
            return {"ok": True}

    # --------------------------------------------------------------------- read
    def list_comments(self, post_id: Any, limit: Any, cursor: Any = None) -> dict[str, Any]:
        post_key = _require_text(post_id, "list_comments.postId must be a non-empty string")
        page_size = _require_limit(limit)
        after = 0 if cursor is None else _require_cursor(cursor)

        with self._lock:
            self._lists += 1
            post = self._posts.get(post_key)
            if post is None:
                return {"items": [], "nextCursor": None}

            remaining = [item for item in post.items if not item.removed and item.cid > after]
            page = remaining[:page_size]
            next_cursor = str(page[-1].cid) if len(remaining) > page_size else None
            return {"items": [self._render(item) for item in page], "nextCursor": next_cursor}

    # -------------------------------------------------------------- introspection
    def state(self, post_id: Any) -> dict[str, Any]:
        with self._lock:
            post = self._posts.get(post_id) if isinstance(post_id, str) else None
            if post is None:
                return {
                    "postId": post_id,
                    "comments": 0,
                    "topLevel": 0,
                    "replies": 0,
                    "deleted": 0,
                    "visible": 0,
                }

            live_top_level = 0
            live_replies = 0
            tombstones = 0
            for item in post.items:
                if item.removed:
                    continue
                if item.deleted:
                    tombstones += 1
                else:
                    live_top_level += 1
                live_replies += sum(1 for reply in item.replies if not reply.removed)

            return {
                "postId": post_id,
                "comments": live_top_level + live_replies,
                "topLevel": live_top_level,
                "replies": live_replies,
                "deleted": tombstones,
                "visible": live_top_level + tombstones,
            }

    def audit(self) -> dict[str, int]:
        with self._lock:
            return {
                "adds": self._adds,
                "deletes": self._deletes,
                "lists": self._lists,
                "distinctIds": len(self._ids),
            }

    # ------------------------------------------------------------------ helpers
    @staticmethod
    def _render(item: _Comment) -> dict[str, Any]:
        return {
            "commentId": str(item.cid),
            "authorId": item.author_id,
            "body": item.body,
            "deleted": item.deleted,
            "replies": [
                {"commentId": str(reply.cid), "authorId": reply.author_id, "body": reply.body}
                for reply in item.replies
                if not reply.removed
            ],
        }


def _require_text(value: Any, message: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ValueError(message)
    return value


def _require_body(value: Any) -> str:
    if not isinstance(value, str):
        raise ValueError(f"add_comment.body must be a string of at most {MAX_BODY_LENGTH} characters")
    text = value.strip()
    if not text or len(text) > MAX_BODY_LENGTH:
        raise ValueError(
            f"add_comment.body must be between 1 and {MAX_BODY_LENGTH} characters after trimming"
        )
    return text


def _require_limit(value: Any) -> int:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or float(value) != int(value):
        raise ValueError(f"list_comments.limit must be an integer between 1 and {MAX_PAGE_SIZE}")
    limit = int(value)
    if limit < 1 or limit > MAX_PAGE_SIZE:
        raise ValueError(f"list_comments.limit must be an integer between 1 and {MAX_PAGE_SIZE}")
    return limit


def _require_cursor(value: Any) -> int:
    text = value.strip() if isinstance(value, str) else ""
    if not text.isdigit() or int(text) < 1:
        raise ValueError("list_comments.cursor must be a commentId returned by a previous page")
    return int(text)


def _parse_id(value: Any) -> int:
    if not isinstance(value, str):
        raise ValueError("commentId must be a decimal string")
    text = value.strip()
    if not text.isdigit():
        raise ValueError("commentId must be a decimal string")
    return int(text)
