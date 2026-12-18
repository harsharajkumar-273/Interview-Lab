# Sliding Window Maximum with Bounded Memory

**Round:** dsa / data structures · **Level:** L4 · **Time budget:** 45 min
**Languages:** Python, JavaScript, Java, C++

---

## Context

A metrics pipeline samples a series once a second and shows a rolling maximum —
peak latency over the last N samples, peak QPS over the last 5 minutes. The naive
answer recomputes the maximum of every window, which is `O(n·k)` per series. With
a fleet of 50k-sample series and a 5-minute window, that is the query that
melts the dashboard.

You are building the window-maximum core: preprocess once, then answer
"maximum of the window that starts here" queries. The graded requirement is
`O(n)` per `max_window` call — `O(n·k)` is the answer that gets rejected in
review, and the harness grades it on the wall clock.

Your implementation lives in `sliding_window.py` / `slidingWindow.mjs` /
`SlidingWindow.java` / `sliding_window.{h,cpp}`. `adapter.*` is already wired and
must stay a thin translation layer — interviewers read it.

## The contract

```text
dispatch(op: string, args: object) -> object
```

| op | args | returns |
| --- | --- | --- |
| `_reset` | `{}` | anything. Called before every case; discard all state. |
| `init` | `{values}` | `{length: int}` — load the series, reset `operations` to 0 |
| `max_window` | `{size}` | `{maxima: [number]}` — the maximum of **every** window of that size, left to right |
| `max_at` | `{index, size}` | `{value: number \| null}` — the maximum of the single window starting at `index` |
| `_state` | `{}` | `{operations: int}` — accepted window queries since the last `init` |

### Semantics, stated precisely

- `values` is an array of numbers (integers or floats; `NaN`/infinity are not
  numbers and are rejected).
- `max_window(size)` returns `n - size + 1` values: `max(values[i .. i+size-1])`
  for `i` from `0` to `n - size`. `size == n` returns a single value; `size == 1`
  returns the series itself.
- **`size > n` returns an empty `maxima` array.** That is the documented choice:
  there is no full window, so there is nothing to report. It is not an error.
- An empty series returns `{maxima: []}` for every valid `size`.
- `max_at(index, size)` answers a **single** window, starting at `index`. If that
  window is not entirely inside the series — `index < 0`, or
  `index + size > n` — it returns `{value: null}`. Out-of-range is a normal
  answer for a point query, not an error.
- `operations` counts accepted window queries: `1` per `max_window` call and `1`
  per `max_at` call, including the calls that return an empty or `null` result.
  Rejected calls do not count. `init` resets it to `0`.

### Validation

| bad input | requirement |
| --- | --- |
| `values` missing, not an array, or holding a non-numeric / non-finite element | raise; the message must contain `values` |
| `size` missing, not an integer, or `< 1` | raise; the message must contain `size` |
| `index` missing or not an integer | raise; the message must contain `index` |

A negative `index` is a **valid integer** and therefore returns `{value: null}`
rather than raising. Range and type are different questions; keep them separate.

## Requirements

1. **`max_window` is O(n)** in the series length, independent of `size`. A
   monotonic deque gives amortised O(1) per element; recomputing every window is
   `O(n·k)`, which is the mistake the large case exists to expose.
2. Memory is **O(n)**, not `O(n·k)`. Precomputing every window's maximum up front
   is the same asymptotic mistake in disguise.
3. `max_at` answers a point query. Scanning its window is `O(size)` and is
   acceptable for the handful of queries the harness makes; if you want `O(1)`
   per query, say how a sparse table gets you there and what it costs to build.
4. **Complexity is graded on the wall clock.** The last case loads 50,000 values
   and evaluates ten large windows: about 5·10⁹ element comparisons if you
   recompute each window, versus 5·10⁵ with a cumulative structure. A correct
   O(n) solution finishes it in tens of milliseconds in every language; a
   recompute-per-window solution blows through the case budget in Python, and in
   JavaScript it survives only because the JIT compiles the inner loop down to
   something close to native code. Read that honestly: the wall clock is a
   *filter*, not a proof. It catches the algorithmic mistake where catching it is
   cheap, and it will not stop a badly written O(n·k) in a compiled language.
   The requirement is O(n) regardless, and the interviewer will read your loop.
5. **Correct maxima for any finite values**, including negative-only series:
   `-9` beats `-5`, so a running maximum seeded with 0 silently corrupts the
   answer.

## Non-goals

No streaming/deque-between-calls state, no `-inf` padding, no window sums or
medians, no multi-series batching, no persistence. Say out loud how each would
change the structure; do not build it.

## What is graded

| Dimension | What the hidden suite checks |
| --- | --- |
| Core maxima | the classic fixture, plus increasing, decreasing and all-equal series |
| `size == 1` and `size == n` | the two boundaries the deque code gets wrong first |
| `size > n` | the documented empty result, for `max_window` and `max_at` |
| Empty series | every query returns empty / `null`, no crash |
| Point queries | `max_at` at the edges, in the middle, and out of range |
| Negative data | maxima over negative-only series, where a 0-initialised max fails |
| Validation | non-array or non-numeric `values`, fractional/zero `size`, fractional `index` |
| Error isolation | rejected calls do not advance `operations` |
| Reset | `init` replaces the series and clears the counter |
| Complexity | 50,000 values, ten large windows inside the case budget: an O(n·k) implementation in an interpreted language is killed by the clock, and every language is still checked against the true maxima |

## The traps

1. **`O(n·k)`.** Correct output, wrong algorithm, and the large case times out.
2. **Deque eviction order.** Popping stale indices before appending, or evicting
   with `>=` instead of `>`, shifts every maximum by one window.
3. **`size > n`.** Some candidates raise, some return a padded array. The
   contract says an empty array.
4. **Out-of-range `max_at`.** Calling it an error fails the case; the contract
   says `{value: null}`. A negative index is a valid integer input.
5. **Negative values and a 0-initialised maximum.** `[−5, −1, −9]` has maxima
   `−1, −1`, never `0`.
6. **Counting rejected calls.** `operations` is part of the contract, so a
   validated-then-counted implementation and a counted-then-validated one differ.

## Engineering notes

- There is no clock inside the task: nothing sleeps, and no behaviour depends on
  real time. The only wall-clock signal is the harness' per-case budget, which is
  how the 50,000-value case is metered.
- If the large case fails while everything else passes, your algorithm is right
  and its complexity is not — that is exactly what the case is for.
- The large case never compares against a literal maxima array. It captures the
  batch answer and requires `max_at` to agree with it, so the two code paths are
  cross-checked against each other.
