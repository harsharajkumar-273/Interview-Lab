# Four-week plan for back-to-back interview loops

Built for someone with interviews already scheduled: four weeks, roughly 90 minutes on
weekdays and one longer loop simulation at each weekend. If you have less time, compress by
keeping the *loops* (week 4) and cutting DSA volume.

The rule that makes this work: **every session ends with `lab score`.** Untracked practice
feels productive and does not improve anything. Your scorecard history is the only honest
progress signal you have.

---

## How to run a session (do this exactly)

1. **Brief** (3 min) — read the spec once. Write the contract and the two invariants you must
   preserve, in your own words, before touching the editor.
2. **Clarify** (5 min) — ask the interviewer at least three requirement questions. If you skip
   this, the rubric scores `problem_framing` at 2 and it is the cheapest point you will lose.
3. **Design** (8 min) — say the plan out loud, including what you are deliberately not doing.
4. **Implement** (rest) — code, run tests early and often. Deadline pressure is the point.
5. **Review** (5 min) — read your own diff as a reviewer: name one risk and one test you owe.
6. **Score** — read the evidence column, not just the number. Write the gap into the failure
   log below.

Hint policy: take a hint only after 10 minutes stuck, and always write down what the hint
told you that you could have derived.

---

## If you are interviewing at entry level, start here

New-grad and intern loops do not ask for a home timeline. The entry-level design rounds are
scoped for a 30-minute slot: three or four requirements, one service, one database, one
region. Work through them in this order, one per session, and read the report before the next:

| Order | Round | What it teaches you to do out loud |
| --- | --- | --- |
| 1 | `parking-garage` | Name the entities before the tables; define the assignment rule; handle "full" |
| 2 | `todo-service` | API table first, then schema, then one honest caching and auth answer |
| 3 | `photo-upload` | Separate bytes from metadata; explain upload and read paths differently |

Then move to `url-shortener` when those three feel easy — it is the same skills with a
capacity conversation added. The interviewer automatically runs at entry level for these
(gentler pacing, no capacity-model demands, lower hire threshold), so do not be surprised if
you are prompted more than you expect: that is the calibration, not a hint that you are
failing.

## Week 1 — contracts, tests, and the project round

| Day | Round | Focus |
| --- | --- | --- |
| 1 | `feature-flag-service` (Python) | Determinism, hashing distribution, rule precedence. Read the report twice. |
| 2 | `feature-flag-service` (Java **or** C++ — your weaker language) | Same task, different language: prove the design transfers. |
| 3 | `lru-cache` | O(1) discipline and edge cases (capacity 0/1, update-then-get). |
| 4 | `rate-limiter` | Injected clock, fractional refill, validation before mutation. |
| 5 | `top-k-stream` | Deterministic tie-breaking — the failure mode that ships to production. |
| 6 (long) | `comment-service` | Threading, pagination stability, soft deletes. |
| 7 | Review | Re-score your two worst sessions; rewrite the failing part from memory. |

By Sunday you should be able to state, for any task, the contract, the invariants, and the
two failure modes you designed against.

## Week 2 — concurrency and systems thinking

| Day | Round | Focus |
| --- | --- | --- |
| 8 | `dedup-pipeline` | Collision safety: why hashing alone is never enough. |
| 9 | `reservation-repair` | Detect → repair → prevent. Dry-run purity and idempotency. |
| 10 | `design-url-shortener` | Capacity math out loud, read path, hot keys. (Do `parking-garage`, `todo-service`, `photo-upload` first if you are interviewing at entry level.) |
| 11 | Repeat day 8 or 9 in the language you are weakest in | Concurrency bugs differ by runtime. |
| 12 | `comment-service` again | Aim to finish 15 minutes faster with all cases passing. |
| 13 | `design-rate-limiter-platform` | Accuracy vs latency tradeoff with numbers attached. |
| 14 | Review | Write down every case that failed because of *validation*, not logic. That is your pattern. |

Concurrency habit to build: before writing any lock, say out loud which read-modify-write
sequence would break without it.

## Week 3 — speed, design depth, and debugging

| Day | Round | Focus |
| --- | --- | --- |
| 15 | `sliding-window-max` | Complexity graded by the wall clock: O(n) or nothing. |
| 16 | `topk-regression` (debug) | Hypothesis before edit; regression test named explicitly. |
| 17 | `design-news-feed` | Fanout strategy, cache invalidation, degradation. |
| 18 | One project round, timed at 75% of budget | Speed rehearsal, not new material. |
| 19 | `lru-cache` + `top-k-stream` back to back | Stamina and context switching. |
| 20 | `design-url-shortener`, 20 minutes only | Compressed loop: requirements and capacity, no deep dive. |
| 21 | Review | Compare day 1 and day 15 reports side by side. |

## Week 4 — full loops and behavioural polish

| Day | Round | Focus |
| --- | --- | --- |
| 22 | Full loop: `rate-limiter` (75 min) → `behavioral-conflict-and-ownership` (35 min) | Talk for 35 minutes without notes. |
| 23 | Full loop: `design-news-feed` → `sliding-window-max` | Design then code. Real loops do this. |
| 24 | `behavioral-incident-and-ambiguity` | Three stories with numbers, cold. |
| 25 | Weakest task from your failure log, from scratch | No revisiting old code. |
| 26 | `dedup-pipeline` or `reservation-repair`, hardest variant | The round most likely to surprise you. |
| 27 | Mock loop with a friend or a second model, if available | Interruption tolerance. |
| 28 | Light: `lab report` on your top three sessions; read the transcript, not the score | |

### Final 48 hours

- No new topics. Re-run two sessions you already scored well on. Confidence is a real input.
- Prepare three behavioural stories with a number each: disagreement, failure, ambiguity.
- Re-read the contract of the round type you have first, not the one you like most.
- Sleep. A tired candidate at 3/5 on communication loses to a rested 4/5.

---

## Failure log

Copy this into your notes and fill one line per failed case. After two weeks, sort by cause.

| Date | Task | Case | Cause (one of: contract, validation, concurrency, complexity, edge case, typo) | Fix you will apply |
| --- | --- | --- | --- | --- |
| | | | | |

Causes are the only actionable output of practice. "I did badly" is not.

## Signs you are ready

- You state a contract and its invariants before opening the editor, unprompted.
- You run tests before you think you are done, and read failures as evidence.
- You can say a complexity out loud and defend it against a variant.
- Your design answers include numbers, a failure mode, and a metric.
- Your behavioural stories are 90 seconds with a metric and a lesson.
- Your scores stop depending on the task: 3.5+ across round types means the loop is the
  remaining risk, not the material.

## Sign the interview is going badly (and what to do)

| Signal | Recovery |
| --- | --- |
| You are coding without a stated plan | Stop, say the plan in two sentences, then continue |
| A case fails and you start editing blindly | Read the assertion, state a hypothesis, then test it |
| The interviewer repeats a question | They are telling you the answer was incomplete: answer the specific words |
| You are 20 minutes over budget with nothing passing | Switch to the visible cases and get one green; partial credit is real |
| A design answer has no numbers | Say your assumptions out loud and do the arithmetic immediately |
