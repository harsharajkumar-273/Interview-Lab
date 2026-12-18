# LRU Cache with O(1) Operations

**Round:** dsa / data structures · **Level:** L4 · **Time budget:** 45 min
**Languages:** Python, JavaScript, Java, C++

---

## Context

Every serving layer we run sits behind a cache, and almost every one of those
caches evicts by *recency*: the thing that was touched longest ago is the least
likely to be touched again. The contract is small — `get`, `put`, `delete` — and
that is exactly why it is a good interview: the hard part is not the API, it is
keeping **two** invariants true at once, in **constant time**, on every path,
including the paths nobody tests by hand.

You are building the eviction core of that cache. Not a client library, not a
network service: the in-memory data structure.

Your implementation lives in `lru_cache.py` / `lruCache.mjs` / `LruCache.java` /
`lru_cache.{h,cpp}`. `adapter.*` is already wired and must stay a thin
translation layer — interviewers read it.

## The contract

```text
dispatch(op: string, args: object) -> object
```

| op | args | returns |
| --- | --- | --- |
| `_reset` | `{}` | anything. Called before every case; discard all state. |
| `configure` | `{capacity}` | `{ok: true, capacity: int}`. Raise on invalid capacity. |
| `put` | `{key, value}` | `{size: int, evicted: string \| null}` |
| `get` | `{key}` | `{found: bool, value: any}` |
| `delete` | `{key}` | `{deleted: bool, size: int}` |
| `_state` | `{}` | `{size: int, order: [string]}` |

### Semantics, stated precisely

- `_state.order` lists keys from **most recently used** to **least recently
  used**, so `order[order.length - 1]` is the next key to be evicted. `size`
  always equals `order.length`.
- The cache starts with **capacity 0**: until `configure` is called it can store
  nothing.
- `configure` sets the capacity **and clears the cache** (it is the reset path).
  Calling it again with a different capacity is legal.
- `put` on an existing key is an **update**: replace the value, promote the key
  to most-recently-used, `size` unchanged, `evicted` is `null`.
- `put` of a new key when the cache is full evicts the least-recently-used key
  and reports it in `evicted`. When there is room, `evicted` is `null`.
- `put` when capacity is `0` stores nothing and reports the key it was given as
  `evicted` — that key was discarded immediately.
- `get` on a present key **promotes** it and returns `{found: true, value}`. A
  value of `null` is a legal stored value, so `found` — never `value` — tells a
  caller whether the key was there.
- `get` on a missing key returns `{found: false, value: null}` and **changes
  nothing**. A miss is not a use.
- `delete` removes the key if present (`deleted: true`) and otherwise reports
  `deleted: false`. Neither form raises and neither changes the capacity.
- Values are opaque JSON: strings, numbers, booleans, `null`, arrays and objects
  all round-trip unchanged.

### Validation

| bad input | requirement |
| --- | --- |
| `capacity` missing, `null`, non-numeric, fractional, or negative | raise; the message must contain `capacity` |
| `key` missing, not a string, or empty | raise; the message must contain `key must be` |

A rejected call must leave the cache exactly as it was.

## Requirements

1. `get`, `put` and `delete` are **O(1) average** in the number of stored keys.
   `_state` may be O(size) — it is an inspection hook for grading, not a hot
   path.
2. Eviction order and promotion order are graded exactly, not statistically.
3. The cache must stay internally consistent after thousands of operations:
   `size == order.length`, no key appears twice in `order`, and every key in
   `order` is retrievable.

## Non-goals

No TTL, no size-aware eviction (bytes), no thread safety, no persistence, no
metrics. Say out loud how you would add each one; do not build it.

## What is graded

| Dimension | What the hidden suite checks |
| --- | --- |
| Eviction order | LRU key is the one evicted, across many interleaved operations |
| Promotion | a `get` hit **and** an update `put` both move a key to the front |
| No spurious promotion | a `get` miss leaves the order untouched |
| Size accounting | updating an existing key never grows `size` |
| Boundaries | capacity 0, capacity 1, and the pre-`configure` default |
| Deletion | delete-then-reinsert re-enters at the front; deleting an absent key is a no-op |
| Value fidelity | strings, numbers, booleans, `null`, arrays and objects round-trip |
| Validation | invalid capacity and invalid key raise; error paths do not corrupt state |
| Bulk consistency | 2500 operations keep `size`, `order` and the eviction count consistent |

## The traps

1. **A read that reorders on a miss.** The most common bug in this round is
   promoting inside `get` before checking whether the key exists.
2. **Updating without promoting.** `put` on an existing key looks like a write,
   not a use, so candidates skip the promotion and fail the eviction order three
   steps later.
3. **Finding the LRU key by scanning.** Correct answers, wrong complexity. If
   `_state` is the only place that walks the structure, you are fine.
4. **Capacity 0 and 1.** Division-free, but the off-by-one that makes "evict only
   when strictly over capacity" wrong shows up precisely here.
5. **Forgetting that `null` is a storable value.** Returning `{found: true,
   value: null}` and `{found: false, value: null}` are different answers.

## Engineering notes

- There is no clock in this task. Nothing sleeps and nothing is graded on wall
  clock; only the harness' own case budget applies.
- If a case fails, the message names the step index and the operation, so you can
  replay the sequence by hand.
