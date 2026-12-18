# Design a Home Timeline for 500M Users

**Round:** system design · **Level:** L5 · **Time budget:** 60 min
**Format:** discussion — expect to be interrupted and pushed

---

## The prompt

Design the home timeline of a social app: users follow each other, posts are ranked,
and the home screen must load fast for hundreds of millions of users.

## What you must cover

1. **Requirements** — functional, non-functional, explicit non-goals, and the read/write ratio.
2. **Capacity** — QPS for feed reads and post writes, cache working set, storage growth
   per year. Derive it from the assumptions, out loud.
3. **Fanout** — write vs read vs hybrid. If hybrid, name the switch threshold and defend it.
   Cover the celebrity case (a user with 100M followers) and the dormant-user case.
4. **Read path** — trace one feed load end to end inside the 200ms budget: cache lookup,
   candidate fetch, ranking, hydration, serialisation. Say where the time goes.
5. **Cache design** — what a timeline entry contains, its size, TTL, invalidation on
   edit/delete/privacy change, and what happens on a cold start.
6. **Ranking boundary** — what happens when ranking is slow or down; what the feed serves
   and how you keep it consistent.
7. **Observability** — the metric that tells you the feed got worse, and the guardrail
   that stops a bad ranking rollout.

## How this is graded

| Dimension | What a strong candidate does |
| --- | --- |
| Requirements | Separates must-haves from nice-to-haves; states non-goals |
| Capacity | Numerically grounded working set and QPS; catches a factor-of-10 slip |
| Fanout | Hybrid strategy with a justified threshold, plus the tail cases |
| Read path | Latency budget broken down per hop, with the bottleneck identified |
| Cache | Entry schema, size math, invalidation and privacy enforcement |
| Failure | Concrete degradation and a metric that detects quality regressions |

## Traps

- Pure fanout-on-write with no treatment of the celebrity case.
- A cache with no invalidation story for deletes or privacy changes.
- Ranking on the read path inside the p99 budget without a candidate-size bound.
- Privacy enforced only at the API layer while cached feeds leak followers-only posts.

## Non-goals

No ads, no direct messaging, no search ranking. One region plus read replicas is fine.
