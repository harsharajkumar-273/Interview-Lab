# Top-K Frequent Items in a Stream

**Round:** dsa / data structures · **Level:** L4 · **Time budget:** 45 min
**Languages:** Python, JavaScript, Java, C++

---

## Context

"Top 10 searches right now", "top 3 error codes this hour", "top 100 slowest
endpoints" — every observability and ranking surface we run is this problem. An
event stream arrives one item at a time; at any moment a caller may ask for the
current leaders.

The interesting half is not counting. It is that the *same* stream, replayed in a
different order, or split across two service replicas, must produce the *same*
leaderboard. That only happens if you define the ordering as a **total order**,
tie-break included, instead of leaning on whatever order your hash map happens to
iterate in.

Your implementation lives in `top_k_stream.py` / `topKStream.mjs` /
`TopKStream.java` / `top_k_stream.{h,cpp}`. `adapter.*` is already wired and must
stay a thin translation layer — interviewers read it.

## The contract

```text
dispatch(op: string, args: object) -> object
```

| op | args | returns |
| --- | --- | --- |
| `_reset` | `{}` | anything. Called before every case; discard all state. |
| `push` | `{item, count?}` | `{count: int, distinct: int}` — this item's new total, and how many distinct items exist |
| `top` | `{k}` | `{items: [{item, count}]}` — at most `k` entries |
| `_state` | `{}` | `{distinct: int, total: int}` — distinct items and total occurrences pushed |

### `push`

- `item` is a **non-empty string**. It is the identity: two pushes with the same
  string are the same item.
- `count` is the number of occurrences to add, defaulting to **1**. It must be an
  integer `>= 1`; `push(item, 5)` and five separate `push(item)` calls leave the
  cache in the same state.
- Returns the item's **new total**, not the increment.

### `top`

- `items` is ordered by **count descending, then item ascending**, where "item
  ascending" is plain lexicographic string comparison — the same rule in every
  language, so `"item10" < "item100" < "item9"` and `"delta" < "gamma"`.
- `k` must be an integer `>= 0`. `k = 0` returns `{items: []}`. `k` larger than
  the number of distinct items returns every item, still ordered.
- Two states with the same counts produce byte-identical output. Nothing may
  depend on insertion order, hash iteration order or map internals.

### `_state`

`total` is the sum of every accepted increment, i.e. `sum of all counts`. It
exists so a caller (and the grader) can check that no accepted push was lost.

### Validation

| bad input | requirement |
| --- | --- |
| `item` missing, empty, or not a string | raise; the message must contain `item` |
| `count` not an integer, or `< 1` | raise; the message must contain `count` |
| `k` missing, not an integer, or `< 0` | raise; the message must contain `k must be` |

A rejected call must leave `count`, `distinct` and `total` exactly as they were —
validate *before* you mutate.

## Requirements

1. `push` is **O(1) average** in the number of distinct items.
2. `top` may be O(d log d) in the number of distinct items `d`. Say out loud how
   a bounded heap of size `k` changes that to O(d log k) and what it costs.
3. Counts are **exact** — this is not a Count-Min sketch, and nothing may be
   evicted, sampled or approximated.
4. The ordering is a total order. Ties are broken by the item string, ascending.

## Non-goals

No windowing ("last 5 minutes"), no decay, no approximate sketches, no
persistence, no concurrency, no per-tenant isolation. Those are the follow-up
questions.

## What is graded

| Dimension | What the hidden suite checks |
| --- | --- |
| Exact counts | small fixtures, item by item, and the running total in `_state` |
| Bulk increments | `push(item, n)` accumulates instead of replacing |
| Tie-break | equal counts come back in ascending item order, including numeric-looking names |
| Order changes | when a count overtakes another, the leaders change accordingly |
| Order independence | insertion order never leaks into the result |
| k boundaries | `k = 0`, `k` greater than the distinct count, `k` bigger than the whole cache |
| Validation | zero/negative/fractional `count`, empty `item`, negative/fractional `k` |
| Error isolation | rejected calls leave counts and totals untouched |
| Heavy hitters | 2000 occurrences end with an exact top 3, and 2000 pushes keep the counters linear |

## The traps

1. **Sorting by count only.** Python's `sort` is stable, so this passes a
   hand-written test whose insertion order happens to match the item order, and
   fails the moment the grader pushes in a different order.
2. **Numeric-aware tie-breaking.** `"item10"` vs `"item9"` is a string
   comparison, not a number comparison.
3. **`count` treated as a replacement.** `push(item, 5)` twice means 10.
4. **Validating after mutating.** An invalid `count` that has already created the
   item changes `distinct` and corrupts the next assertion.
5. **`k` as cache state.** Caching the last `k` items (or raising when the stream
   has fewer items than `k`) fails the boundary cases.

## Engineering notes

- There is no clock in this task: nothing sleeps and no timing is graded; only
  the harness' own case budget applies.
- The heavy-hitter fixture uses bulk `count` increments so it stays readable; a
  separate aggregate case issues 2000 real `push` calls and checks that the
  running counter is exactly linear.
