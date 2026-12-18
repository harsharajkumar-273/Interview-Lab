# Deterministic Feature Flag Service

**Round:** project / domain coding · **Level:** L4 · **Time budget:** 75 min
**Languages:** Python, JavaScript, Java, C++

---

## Context

Every large product org ships features behind flags. A flag platform answers one
question hundreds of thousands of times per second: *for this user, is this
feature on?* — and it must answer **consistently**. A user who sees the new
checkout flow on one request and the old one on the next is a support ticket,
a corrupted experiment, and a lost conversion.

You are building the assignment core of that platform. Not the UI, not the
storage layer: the evaluation engine.

## The contract you must implement

The harness talks to your code through a single entry point (already wired in
`adapter.*`):

```text
dispatch(op: string, args: object) -> object
```

| op | args | returns |
| --- | --- | --- |
| `_reset` | `{}` | anything. Reset **all** state; called before every test case. |
| `create_flag` | `{key, rolloutPercent, rules?}` | `{ok: true}`. Raise on invalid input or duplicate key. |
| `update_rollout` | `{key, rolloutPercent}` | `{ok: true}`. Raise on unknown key or invalid percentage. |
| `assign` | `{userId, flagKey, attributes?}` | `{on: bool, bucket: int, reason: "rule" \| "rollout" \| "unknown_flag"}` |
| `_audit` | `{}` | `{assignments: int, distinctUsers: int}` |

> Your real implementation belongs in the service file (`feature_flag_service.py`
> etc.). `adapter.*` should stay a thin translation layer — interviewers read it.

### Bucketing

`bucket` is an integer in `[0, 100)` and is a **pure deterministic function of
`(flagKey, userId)`**. Same input, same bucket, forever, in every call and every
thread. Any well-distributed hash is accepted — the suite asserts *properties*
(distribution uniformity, stability, independence from other flags), never
literal bucket values.

### Rules

```json
{ "attribute": "country", "operator": "in", "values": ["US", "CA"], "result": "on" }
```

- Operators: `in`, `not_in`, `equals`.
- Evaluated in array order; **first match wins**.
- `result` is `"on"` or `"off"`.
- A rule whose attribute is missing from `attributes` **does not match** (do not throw).

### Rollouts

`rolloutPercent` ∈ `[0, 100]`. A user no rule matched is `on` when
`bucket < rolloutPercent`. `0` → nobody, `100` → everybody.

### Validation

- `rolloutPercent` outside `[0, 100]`, non-numeric, or boolean → raise an error
  whose message contains `rolloutPercent`.
- Empty / non-string flag key → raise.
- Duplicate `create_flag` for the same key → raise.

### Audit

`_audit` returns the number of `assign` calls served and the number of distinct
`userId`s seen, so the concurrency case can verify nothing was lost or double
counted under parallel load.

## What is graded

| Dimension | What the hidden suite checks |
| --- | --- |
| Determinism | repeat calls return identical buckets and results |
| Distribution | 4000 users bucketed across 10 bins, each within tolerance of uniform |
| Rollout correctness | measured on-rate over thousands of users ≈ configured percentage (±3 points) |
| Rule semantics | targeting, first-match priority, missing attributes, `not_in` / `equals` |
| Live updates | changing a rollout flips the result without moving the user's bucket |
| Failure paths | unknown flag → off/`unknown_flag`/`-1`; invalid input raises |
| Concurrency | 8 threads × 200 assignments, audit counts must be exact |

## Non-goals

No persistence, no HTTP server, no flag versioning, no auth. In-memory state is
correct for this round; the follow-up questions will explore what breaks at
scale.

## Engineering notes

- Keep the bucketing function **pure and outside any lock** — it is called on
  every request and must not contend.
- Decide and document the rule-vs-rollout precedence in your own words.
- If a case fails, read the message: it reports the observed rate or the skewed
  bin, not just "expected X got Y".
