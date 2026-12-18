# Design a To-Do Service API

**Round:** system design · **Level:** entry level (new grad / early career) · **Time budget:** 30 min
**Format:** discussion — API first, then schema, then one scaling answer

---

## This is an entry-level round

Most candidates lose points here by designing something enormous. The winning answer is a
small, complete design: five endpoints, a schema that supports them, a cache where it earns
its place, and a clear permission rule. **Complete and simple beats ambitious and unfinished.**

## The prompt

Design the backend for a to-do app. A user has lists; a list has tasks; tasks can be created,
edited, completed and deleted; the board loads fast.

## What you must cover

1. **API** — a table of method, path, request, response and status codes. Five endpoints is
   plenty. Include how errors look.
2. **Schema** — tables, columns, primary keys, foreign keys, and the one index the board read
   needs.
3. **Reads vs writes** — which endpoint is hottest, and what you do about it. If you add a
   cache, name the cache key and the invalidation rule.
4. **Authorisation** — how a request is tied to a user, on every endpoint.
5. **One honest scaling answer** — what breaks first at 10x, and what you would do about it.

## How this is graded at entry level

| Dimension | What an entry-level hire does |
| --- | --- |
| API | Complete, consistent, with status codes and an error shape |
| Schema | Correct keys, sensible types, an index that matches the read |
| Reasoning | Explains why a cache helps here and what makes it stale |
| Safety | Authorisation is part of the design, not an afterthought |
| Communication | Walks the interviewer through it in order, invites correction |

You are **not** graded on: microservices, event sourcing, sharding, or multi-region. If you
mention them, be ready to say what problem they solve here — usually none.

## Traps that cost points at this level

- Designing the schema before the API, then bending the API to fit the tables.
- A cache with no invalidation story (`"Redis"` is not an answer).
- Endpoints that take a `userId` from the request body instead of the token.
- `200 OK` for everything, including errors.
- No pagination on a list that can hold 10,000 tasks.

## Non-goals

Sharing, real-time sync, full-text search, offline mode. State them, then stop.
