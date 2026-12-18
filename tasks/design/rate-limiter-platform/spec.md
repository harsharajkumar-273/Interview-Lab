# Design a Multi-Tenant Rate Limiting Platform

**Round:** system design · **Level:** L5 · **Time budget:** 60 min
**Format:** discussion — expect adversarial follow-ups

---

## The prompt

Design the internal rate limiting service that every product team calls before serving
traffic. Hundreds of services, thousands of rules, a sub-millisecond budget per decision,
and one hard requirement: **the limiter must never be the reason the fleet goes down.**

## What you must cover

1. **Contract** — the decision API (what is a key, what is a cost, what comes back), the
   latency budget, and who owns the counter state.
2. **Algorithm** — token bucket vs sliding window (log or counter). Memory per key, burst
   semantics, and the accuracy you actually get.
3. **State placement** — central store, local shard, or hybrid. Name the drift budget and
   the reconciliation story; a limiter that is "mostly" correct is a decision, so state it.
4. **Hot keys** — a handful of tenants dominate traffic. How does your design avoid making
   them a single shard's problem?
5. **Control plane** — how rules are authored, versioned, validated, rolled out, and rolled
   back in under a minute, without every data plane node polling in lockstep.
6. **Failure modes** — limiter down, state store partitioned, clock skew, and a bad rule.
   State fail-open vs fail-closed **per traffic class** and defend it.
7. **Verification** — how you prove a limit is enforced under 100k concurrent clients, and
   the metrics that tell you the limiter is lying.

## How this is graded

| Dimension | What a strong candidate does |
| --- | --- |
| Requirements | Nails the decision contract and latency budget before choosing anything |
| Algorithm | Picks one, states memory per key and burst semantics, admits the accuracy edge |
| Tradeoffs | Explicit accuracy-vs-latency decision with a number attached |
| Hot keys | Prevents a single tenant from saturating one shard; sharding key is defended |
| Operations | Safe rule rollout with validation, versioning and fast rollback |
| Failure | Per-class fail-open/closed policy, justified, with the blast radius described |

## Traps

- "We'll use Redis Lua scripts" with no story for the hop, the partition, or the hot key.
- Defaulting to fail-closed for everything, then discovering checkout is down.
- Config push by 1-second polling from every node — a stampede you designed yourself.
- No clock discipline: sliding windows depend on time, and clocks drift.
- Claiming 5% accuracy without saying over what window and at what load.

## Non-goals

No billing, no per-endpoint UI. Global cross-region limits are optional; if you take them
on, say what they cost.
