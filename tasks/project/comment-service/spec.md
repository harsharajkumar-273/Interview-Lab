# Thread-safe Comment and Reply Service

**Round:** project / domain coding · **Level:** L4 · **Time budget:** 70 min
**Languages:** Python, JavaScript, Java, C++

---

## Context

A feed post gets a thousand comments in the first hour. Three things have to hold
while that happens, and all three are easy to get wrong:

1. **Threads stay readable.** A moderator deletes a comment that has replies
   under it. If the comment vanishes, the replies become orphans hanging off
   nothing; if it stays, the deleted text is still on the internet.
2. **Scrolling is stable.** A client pages through the thread while new comments
   arrive. Nobody may see a comment twice, and nobody may miss one — an
   offset-based cursor silently skips a comment the instant somebody posts.
3. **Concurrent writes stay exact.** Two requests posting at the same moment must
   not receive the same id, and no comment may be lost.

You are building the comment core: the write path, the read path, the delete
path, and the shared state that has to survive eight threads at once.

## The contract you must implement

The harness talks to your code through a single entry point (already wired in
`adapter.*`):

```text
dispatch(op: string, args: object) -> object
```

| op | args | returns |
| --- | --- | --- |
| `_reset` | `{}` | anything. Reset **all** state; called before every case. |
| `add_comment` | `{postId, authorId, body, parentId?}` | `{commentId}`. Raise on invalid input. |
| `list_comments` | `{postId, limit, cursor?}` | `{items, nextCursor}` |
| `delete_comment` | `{commentId}` | `{ok: true}` |
| `_state` | `{postId}` | `{postId, comments, topLevel, replies, deleted, visible}` |
| `_audit` | `{}` | `{adds, deletes, lists, distinctIds}` |

> Your real implementation belongs in the service file (`comment_service.py`
> etc.). `adapter.*` should stay a thin translation layer — interviewers read it.

### Posts are implicit

There is no `create_post`. The first `add_comment` for a `postId` creates it, and
reading an unknown post is not an error: it returns `{items: [], nextCursor: null}`.

### Adding

- `postId` and `authorId` must be non-empty strings after trimming.
- `body` must be a string; after trimming it must be non-empty and at most
  **500 characters**. Store the trimmed text — what you list is what you
  validated.
- `parentId`, when present, must name an existing **top-level** comment on the
  **same** post that has not been removed from the listing. A reply to a reply, a
  reply to a missing comment, a reply across posts, or a reply to a comment that
  has already been removed all raise.
- Two levels only. Replies never contain replies.
- `commentId` is the **decimal string of the comment's creation number**: the
  first comment the service ever creates gets `"1"`, and the number increases by
  one per comment — top-level and replies alike. Ids are never reused, not even
  after a delete, and two comments never share one. The suite addresses comments
  by id, so this format is part of the contract (in production it would be a
  generated key instead).

### Listing

`list_comments {postId, limit, cursor?}` returns the top-level comments in
**creation order (oldest first)**, each with its replies inline in creation
order:

```json
{ "items": [ { "commentId": "1", "authorId": "u1", "body": "hi",
               "deleted": false,
               "replies": [ { "commentId": "2", "authorId": "u2", "body": "me too" } ] } ],
  "nextCursor": null }
```

- `limit` is an integer in `[1, 100]` and is required.
- `nextCursor` is the cursor for the next page, or `null` when nothing is left.
- A page contains at most `limit` items; a short page is normal at the end.
- **Response shapes are exact.** `list_comments` returns exactly `items` and
  `nextCursor`; a listed top-level comment has exactly `commentId`, `authorId`,
  `body`, `deleted` and `replies`; an entry in `replies` has exactly
  `commentId`, `authorId` and `body`. `add_comment` returns exactly
  `{commentId}`, `delete_comment` exactly `{ok: true}`, `_state` exactly the six
  fields shown below and `_audit` exactly its four counters. Nothing extra.

**Cursor format (pinned for grading).** A cursor is the `commentId` of the last
item the client received: the next page is the top-level comments created after
it. `nextCursor` is therefore the id of the last item on this page, and an empty
string, `0`, a negative number or a non-numeric string is not a cursor and
raises; a well-formed cursor past the last comment simply returns an empty page.

This is why ids are sequential: because a comment's number is its creation order
in the whole service, "after this id" is a *position*, not an offset. Comments
created *after* the client's cursor have higher numbers and can never shift the
page it is already on, and a comment deleted mid-walk does not move anything
else. You are graded on that property, not on the encoding.

### Deleting

`delete_comment {commentId}` is a **soft delete with a stated policy**:

| case | result |
| --- | --- |
| unknown id | raises, message names `commentId` |
| already deleted | succeeds, changes nothing (idempotent) |
| top-level, has at least one live reply | stays in the listing as a **tombstone**: `deleted: true`, `body: ""`, replies untouched, and it still accepts new replies |
| top-level, no replies | removed from the listing entirely |
| reply | removed from its parent's `replies` |
| tombstone whose last live reply is deleted | removed from the listing entirely |

A thread survives exactly as long as it has something left to read. Removed
comments are gone: they are not listed and they are not a valid `parentId`.

### Introspection

`_state {postId}`:

```json
{ "postId": "p1", "comments": 4, "topLevel": 2, "replies": 2,
  "deleted": 1, "visible": 3 }
```

- `comments` — live (not deleted) comments, top-level and replies.
- `topLevel` — live top-level comments. `replies` — live replies.
  `comments == topLevel + replies` always.
- `deleted` — tombstones still in the listing.
- `visible` — how many items `list_comments` returns across all pages, so
  `visible == topLevel + deleted`.
- An unknown post reports zeros.

`_audit {}` returns `{adds, deletes, lists, distinctIds}`: successful
`add_comment` / `delete_comment` / `list_comments` calls, and the number of
distinct comment ids ever issued. `distinctIds == adds` is the invariant that
catches an id generator that hands the same id to two threads.

## What is graded

| Dimension | What the hidden suite checks |
| --- | --- |
| Validation | empty / blank / oversized body, blank author or post, bad `limit`, bad cursor — each naming its field |
| Parent rules | reply to a reply, reply to a missing comment, reply across posts, reply to a removed comment |
| Ordering | oldest-first for both top level and replies |
| Pagination | three-page walks, no duplicates and no skips while new comments are inserted mid-walk, exhausted cursor is `null` |
| Soft delete | tombstone with replies, silent removal of childless comments, cascade when the last reply goes, idempotency |
| Isolation | a delete in one post never disturbs another |
| Audit | `adds`, `deletes`, `lists`, `distinctIds` stay consistent |
| Concurrency | 8 threads × 50 parallel adds produce exactly 400 distinct ids, 400 comments, no loss |

## Non-goals

No nested replies, no edit, no votes, no auth, no persistence, no rate limiting,
no full-text search. In-memory state is correct for this round.

## Engineering notes

- One lock around the write path (id allocation, the per-post list, the counters)
  is the expected answer. Say which invariant made you take it.
- Decide the delete policy in prose before the code; the cascade rule is the
  part candidates get wrong.
- A cursor must be a position you can still interpret after the item at that
  position has been deleted.
- If a case fails, read the message: it names the step, the expected id, the
  page boundary or the counter that drifted.
