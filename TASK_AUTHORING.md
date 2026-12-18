# Task authoring guide

Everything in `tasks/` is content: one directory per task, discovered automatically
at startup. This document is the contract a task must satisfy so that the same
`cases.json` grades identically in Python, JavaScript, Java and C++.

Reference implementation of every rule here: `tasks/project/feature-flag-service/`.

```
tasks/<round>/<task-id>/
├── task.json          # manifest (required)
├── spec.md            # the brief the candidate reads (required for every round)
├── cases.json         # executable cases (required for project/dsa/debug rounds)
├── rubric.md          # optional extra grading guidance for the AI interviewer
├── starter/<lang>/    # scaffold the candidate starts from (required per language)
└── solution/<lang>/   # author's reference solution (required unless the round has no code)
```

`<round>` is one of `project`, `dsa`, `design`, `behavioral`, `debug`.
`<lang>` is one of `python`, `js`, `java`, `cpp`.

---

## 1. task.json

```json
{
  "id": "rate-limiter",
  "round": "project",
  "title": "Thread-safe Token Bucket Rate Limiter",
  "subtitle": "One line that appears under the title in the UI",
  "difficulty": "L4",
  "timeBudgetMin": 60,
  "languages": ["python", "js", "java", "cpp"],
  "tags": ["concurrency", "api-design"],
  "companies": ["Google", "Stripe"],
  "accent": "concurrency",
  "brief": "2-4 sentences. What the candidate builds and why it is hard.",
  "visibleCases": 2,
  "hints": ["hint the AI can release, escalating", "...", "..."],
  "followUps": ["post-implementation question the interviewer will push on"],
  "evaluationFocus": ["what a strong candidate does that a weak one does not"],
  "clarifications": [{ "q": "question a candidate might ask", "a": "in-character answer" }]
}
```

- `visibleCases`: how many cases are shown before submitting. Mark specific cases
  with `"visible": true` to control exactly which.
- `clarifications` is the answer key the AI interviewer uses. Write 4-8 entries,
  including the boundaries candidates always probe (defaults, error behaviour,
  ordering, precision).

---

## 2. The dispatch contract

Every task exposes exactly one entry point per language:

| language | file | signature |
| --- | --- | --- |
| python | `adapter.py` | `def dispatch(op: str, args: dict) -> Any` |
| js | `adapter.mjs` | `export async function dispatch(op, args)` (may be sync) |
| java | `Adapter.java` | `public static Object dispatch(String op, Json.J args)` |
| cpp | `adapter.cpp` | depends on `harness_api.h`; define `lab::Json lab::dispatch(const std::string&, const lab::Json&)` |

`adapter.*` is a **thin translation layer**: the candidate's real logic lives in
separate files (`rate_limiter.py`, `RateLimiter.java`, …). Reviewers read the
adapter, so keep it honest.

Required ops for every coded task:

- `_reset` → `{}`. Called before every case. Must clear all state. Adapters may
  rebuild their service object instead of implementing per-field resets.
- plus whatever domain ops the task defines. Document them in `spec.md` in a table.

`_reset` is the only reserved op. Everything else is yours.

### Argument and return values

Values cross the boundary as plain JSON: `null`, booleans, numbers, strings,
arrays, objects. Per-language conventions:

- **python** — `dict` / `list` / `int` / `float` / `str` / `bool`. Tuples and sets
  are normalised by the driver.
- **js** — plain objects/arrays; `Map`/`Set` are normalised too. Async is allowed.
- **java** — return `Map<String,Object>`, `List<Object>`, `String`, `Boolean`,
  `Long`, `Double`. Read arguments with `Json.J` getters (`str`, `asInt`,
  `asDouble`, `asBool`, `list`, `obj`, `has`).
- **cpp** — return `lab::Json`. Build with `Json::object()` / `Json::array()` +
  `.set(k, v)` / `.push(v)`; read with `get_str`, `get_int`, `get_num`,
  `get_bool`, `operator[]`, `.items`, `.fields`.

Numbers compare numerically (`42 == 42.0`), booleans never compare equal to
numbers. Integers in Java/C++ must be emitted as integral values, not `42.5`.

`expectShape` `type: "int"` is strictest in Python (a `3.0` float fails) and lenient
in JS/C++ (any integral value passes). References should emit native integers per
language; use `expect` when you need numeric equality across all four.

---

## 3. cases.json

```json
{
  "version": 1,
  "note": "optional human note",
  "cases": [ /* ... */ ]
}
```

### Common fields

| field | meaning |
| --- | --- |
| `id` | unique, kebab-case, stable (reports key off it) |
| `name` | human label shown in reports |
| `weight` | default 1; use 2-3 for the case that actually proves the skill |
| `visible` | `true` shows the case before submission |
| `mode` | `call` (default), `steps`, `concurrency`, `aggregate` |
| `timeoutMs` | expected budget for a concurrency/aggregate case. The runner enforces one process-wide ceiling (sum of case budgets, floored at 15s and capped at 300s) and attributes a `timeout` to the case that was running when the process was killed. Order heavy cases last so the attribution is unambiguous. |

### Assertions (usable at case level and on every step)

**Every assertion present on a case or step must hold.** They are evaluated in a fixed
order (`expectError`, `expect`, `expectShape`, `expectApprox`, `expectSameAs`,
`expectDifferentFrom`, `expectContains`, `expectAny`, `expectTrue`) and the first
failure is reported. Combining `expectShape` with `expectSameAs` is therefore a real
double check, not a silent override.

| assertion | passes when |
| --- | --- |
| `expect` | deep-equals the returned value |
| `expectShape` | returned object matches per-field rules (see below) |
| `expectApprox` | `{value, tolerance}` — number within tolerance |
| `expectSameAs` | equals a captured value: `"name"` or `{name, path}` |
| `expectDifferentFrom` | differs from a captured value |
| `expectContains` | returned JSON contains the substring |
| `expectAny` | deep-equals one of the listed values |
| `expectTrue` | returned value is truthy |
| `expectError` | the call raised; the message contains the string, or `"*"` for any error |

`expectShape` rules per field: `type` (`int`/`number`/`bool`/`string`/`array`/
`object`), `min`, `max`, `oneOf`, `equals`, `minLen`, `maxLen` (length of a string,
array or object — implemented identically in all four drivers). Example:

```json
"expectShape": {
  "on":     { "type": "bool" },
  "bucket": { "type": "int", "min": 0, "max": 99 },
  "reason": { "oneOf": ["rule", "rollout"] }
}
```

Use `expectShape` instead of `expect` whenever the exact value is
implementation-defined but its *shape* is the requirement. This is what keeps a
task language-neutral and cheat-resistant.

### `mode: "call"` — one invocation

```json
{ "id": "unknown-key", "op": "acquire", "args": { "key": "x" }, "expect": { "allowed": false } }
```

### `mode: "steps"` — a sequence, state carries over within the case

```json
{
  "id": "refill-then-consume",
  "mode": "steps",
  "steps": [
    { "op": "acquire", "args": { "key": "a", "tokens": 5 } },
    { "op": "advance_clock", "args": { "ms": 1000 } },
    { "op": "acquire", "args": { "key": "a", "tokens": 1 },
      "capture": { "as": "first", "path": "remaining" } },
    { "op": "acquire", "args": { "key": "a", "tokens": 1 },
      "expectSameAs": { "name": "first", "path": "remaining" } }
  ]
}
```

- A step fails the case at its index; the message names the step.
- `capture: {as, path?}` stores the step's result (or a dotted path within it).
- Steps run sequentially — perfect for clock injection, optimistic concurrency,
  idempotency and "same key twice" checks.

**Time-dependent tasks**: never sleep. Expose an `advance_clock` (or
`shorten_window`) op so time is injected, and say so in the spec. Sleeping makes
suites slow and flaky.

### `mode: "concurrency"` — threads hammer one op

```json
{
  "id": "concurrent-acquire",
  "mode": "concurrency",
  "setup": [{ "op": "configure", "args": { "key": "hot", "capacity": 42, "refillPerSecond": 0 } }],
  "threads": 8,
  "iterations": 100,
  "op": "acquire",
  "args": { "key": "hot" },
  "argsPerThread": true,
  "then": [{ "op": "_state", "args": {}, "expect": { "granted": 42 } }],
  "timeoutMs": 20000
}
```

- Python/Java/C++ use real threads released together by a barrier; JS launches
  `threads * iterations` promises. A task graded across all four must therefore
  be defeated by a *race*, not by OS-level parallelism — design the invariant so
  that interleaved read-modify-write breaks it (counts, unique grants, cached
  sizes).
- `setup` steps run **before** the threads start (identical in all four drivers), so a
  concurrency case can pre-load state: configure a limiter, create a flag, seed inventory.
- `argsPerThread: true` adds `thread: <index>` to each call's args.
- Post-conditions go in `then` (a steps array).
- If the process is killed for exceeding the timeout, the case is reported as
  `timeout` — deadlocks are detected, not hidden.
- A JS `dispatch` that is synchronous cannot race; for a task that must catch a real
  read-modify-write race, state that in the spec and rely on Python/Java/C++ for the
  thread-level proof.

### `mode: "aggregate"` — statistics over many calls

```json
{
  "id": "distribution",
  "mode": "aggregate",
  "setup": [{ "op": "create", "args": { "key": "f" } }],
  "op": "assign",
  "args": { "userId": "user-{i}", "flagKey": "f" },
  "count": 4000,
  "assert": [
    { "path": "on", "rate": 0.3, "tolerance": 0.03 },
    { "path": "bucket", "distribution": "uniform", "bins": 10, "min": 0, "max": 100, "tolerance": 0.12 },
    { "path": "bucket", "distinct": 80 }
  ]
}
```

- `{i}` in `args` is replaced by the call index (strings, nested objects/arrays).
- `rate` — fraction of truthy values at `path`, compared to `rate ± tolerance`.
- `distribution` — numeric values at `path` spread evenly over `bins` bins in
  `[min, max]`; each bin must land within `tolerance` of the expected count.
- `distinct` — minimum number of distinct values.
- Keep `count` between 500 and 5000: enough for stable statistics, fast enough to
  run on every `lab test`.

---

## 4. Writing a good task (MAANG bar)

A task is worth practising only if a plausible-looking solution fails it.

1. **Grade behaviour, not literals.** No hardcoded hash values, ids or timings.
   Assert shapes, invariants, statistics and post-conditions.
2. **Make the hidden cases the hard ones.** 2-3 visible cases cover the happy
   path; the hidden ones cover validation, ordering, boundary values, error
   isolation and concurrency.
3. **One case per skill.** Weight the case that proves the core requirement.
4. **Fail loudly and specifically.** The driver already reports expected vs
   actual; make sure your `name` tells the candidate what behaviour is missing.
5. **15-20 cases** per task. Fewer feels arbitrary, more gets slow.
6. **The starter must compile and run.** Give signatures, docstrings, TODOs and
   data-structure hints — never the algorithm. All starter stubs raise
   `NotImplementedError` / `throw new Error` / `UnsupportedOperationException` /
   `std::logic_error`.
7. **The spec is the interview.** Write it like a ticket from a senior engineer:
   context, contract table, requirements, non-goals, what is graded, and 2-4
   traps that reward careful reading.
8. **Solutions are references, not productions of the tests.** Write the code you
   would want to see in review with comments explaining the tradeoffs.

---

## 5. Verifying a task

```bash
node scripts/selftest.js --task <task-id>            # reference + starter, all languages
node scripts/selftest.js --task <task-id> --no-starters
node src/cli.js start <task-id> --lang python        # then edit and run for real
```

The self-test is the acceptance gate: **every reference must pass 100% of its own
cases in every supported language**, and every starter must compile. A task whose
reference fails is a broken task, no matter how good the prose is.
