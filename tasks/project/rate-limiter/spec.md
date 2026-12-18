# Thread-safe Multi-Key Rate Limiter

**Round:** project / domain coding · **Level:** L4 · **Time budget:** 70 min
**Languages:** Python, JavaScript, Java, C++

---

## Context

Every public API you have ever called sits behind a limiter. It runs on the hot
path of the gateway — tens of thousands of calls per second, all sharing one
process — and its job is unglamorous and unforgiving: *let exactly as much
traffic through as the policy allows, and never a token more.*

Getting it wrong is expensive in both directions. Grant a token twice and a
single client can melt your database. Lose the fraction of a token that refilled
between two calls and a well-behaved client gets throttled at 60% of the rate you
promised it.

You are building the limiter core. Not the HTTP layer, not the config store: the
bucket engine, its clock, its memory bound, and its concurrency story.

## The contract you must implement

The harness talks to your code through a single entry point (already wired in
`adapter.*`):

```text
dispatch(op: string, args: object) -> object
```

| op | args | returns |
| --- | --- | --- |
| `_reset` | `{}` | anything. Reset **all** state, including the clock; called before every case. |
| `configure` | `{key, capacity, refillPerSecond}` | `{ok: true}`. Raise on invalid input. |
| `acquire` | `{key, tokens?}` | `{allowed: bool, remaining: int, retryAfterMs?: int}` |
| `advance_clock` | `{ms}` | `{nowMs: int}` — advance the injected clock, return the new reading. |
| `_state` | `{key?}` | see *Introspection* below |
| `_audit` | `{}` | `{requests, allowed, rejected, grantedTokens}` |

> Your real implementation belongs in the service file (`rate_limiter.py`
> etc.). `adapter.*` should stay a thin translation layer — interviewers read it.

### The clock is injected

The service owns a **logical clock in milliseconds that starts at 0** after
`_reset`. It is the *only* time source: no `time.time()`, no `Date.now()`, no
`nanoTime()`, no `steady_clock`. `advance_clock {ms}` adds `ms` (an integer ≥ 0)
and returns the new reading. Nothing in this task sleeps — time is data.

`_state {key}` also reports the current reading as `nowMs`, so a wall-clock
implementation cannot hide.

### The bucket

Each key has a **token bucket**: a continuous balance in `[0, capacity]`, plus
the logical time of its last refill. A bucket is created lazily on the first
`acquire` for that key and **starts full**.

`acquire {key, tokens?}`:

1. Refill: `balance = min(capacity, balance + (now - lastRefillMs) * refillPerSecond / 1000)`,
   then set `lastRefillMs = now`. The balance is **continuous**; the fraction is
   never dropped.
2. If `balance >= tokens`: consume, `allowed: true`.
3. Otherwise: `allowed: false`, and `retryAfterMs` =
   `ceil((tokens - balance) * 1000 / refillPerSecond)` — the smallest whole number
   of milliseconds after which the same request would succeed. Round **up**.

`remaining` is the number of whole tokens left in the bucket *after* the call,
i.e. `floor(balance)`.

### Policies

| case | capacity | refillPerSecond |
| --- | --- | --- |
| `configure {key, capacity, refillPerSecond}` | integer ≥ 1 | number ≥ 0, fractional allowed |
| key never configured ("default policy") | `10` | `1` |

`refillPerSecond: 0` means a static bucket that never refills — valid, and in
that case a refusal carries **no** `retryAfterMs` key at all (the wait is
infinite).

Re-configuring an existing key replaces its policy **and resets its bucket to
full** at the current logical time.

### Validation

Every message must contain the named substring.

| input | raises containing |
| --- | --- |
| `configure.key` empty, blank or not a string | `key` |
| `configure.capacity` not an integer ≥ 1 (booleans are not integers) | `capacity` |
| `configure.refillPerSecond` not a finite number ≥ 0 | `refillPerSecond` |
| `acquire.key` empty, blank or not a string | `key` |
| `acquire.tokens` not an integer in `[1, capacity]` | `tokens` |
| `advance_clock.ms` not an integer ≥ 0 | `ms` |

A call that fails validation changes nothing: no bucket is created, no counter
moves, and a half-written policy is never left behind.

### Bounded memory: idle eviction

The service must not grow without bound. It retains bucket state only while that
state can still change an outcome. On every `acquire` and `_state`, drop the
bucket for key `k` when **both** hold:

1. it has been idle for at least `IDLE_TTL_MS = 60000` logical milliseconds
   (idle = since the last `acquire` for `k`), and
2. it would be **full** at the current logical time anyway
   (`balance + (now - lastRefillMs) * refillPerSecond / 1000 >= capacity`).

Both conditions matter. Condition 2 is what makes eviction *lossless*: the bucket
you drop is indistinguishable from the fresh full bucket the next `acquire`
creates. Dropping a drained bucket with a slow refill would hand the caller free
tokens. `configure` never evicts and nothing ever evicts a **policy** — only
bucket state.

### Introspection

`_state {key}`:

```json
{ "key": "api", "configured": true, "tracked": true,
  "capacity": 5, "refillPerSecond": 2, "remaining": 3, "nowMs": 1000 }
```

`capacity`/`refillPerSecond` are the *effective* policy (defaults included),
`tracked` says whether bucket state is retained, and `remaining` is the whole
tokens available now — for an untracked key that is simply `capacity`. `_state`
must not create state.

`_state {}`:

```json
{ "keys": ["api", "search"], "configured": 2,
  "tracked": ["api"], "remaining": {"api": 3} }
```

`keys` and `tracked` are sorted; `configured` is the number of configured keys,
and `remaining` has one entry per tracked key.

`_audit {}` returns `{requests, allowed, rejected, grantedTokens}`:
`requests == allowed + rejected` always, and `grantedTokens` is the sum of the
token counts of the allowed calls.

## What is graded

| Dimension | What the hidden suite checks |
| --- | --- |
| Burst | a fresh bucket spends exactly `capacity`, then refuses |
| Fractional refill | 1000 ms + 500 ms + 500 ms at half a token per second buys exactly one token; no fraction lost, nothing inflated |
| Cap | a long idle period refills to `capacity`, never beyond |
| Clock | the injected clock is the only time source (`advance_clock`, `nowMs`, a 1M token/s policy) |
| Retry hint | `retryAfterMs` is the correct ceiling, and honouring it always succeeds |
| Isolation | one key draining never touches another |
| Defaults | unconfigured keys use the documented default policy, not an error |
| Validation | every rule above, with the substring named, and no state left behind |
| Bounded memory | eviction at exactly `IDLE_TTL_MS` when full, **never** when drained |
| Concurrency | 8 threads × 200 racing acquires grant exactly `capacity` tokens, and the audit totals are exact |
| Clock safety | 8 threads × 100 `advance_clock` calls produce exactly the arithmetic sum |

## Non-goals

No persistence, no HTTP server, no distributed quota, no configuration hot
reload, no metrics export beyond `_audit`. Single process, in memory.

## Engineering notes

- Keep the critical section **small but indivisible**: read the balance, decide,
  write it back, and update the audit counters in the same atomic step. That
  section is the entire point of the round.
- `retryAfterMs` is a hint you must be able to keep: rounding it down is a bug.
- If a case fails, read the message — it reports the observed balance, the
  expected ceiling, or the exact audit totals.
- The same suite runs in all four languages, but the runtimes differ: CPython's
  GIL and a synchronous Node `dispatch` can mask a missing lock. Do not read a
  green Python or JS run as proof of thread safety — the Java and C++ runs are
  the honest test, and the graders see all four.
- The follow-up questions go after the code works; they are about sharding,
  thundering herds and restart behaviour.
