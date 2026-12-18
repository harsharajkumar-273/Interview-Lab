# Design a URL Shortener That Survives a Hot Link

**Round:** system design · **Level:** L4 · **Time budget:** 45 min
**Format:** discussion — the interviewer drives, you design out loud

---

## The prompt

Build a service that turns a long URL into a short code and redirects visitors from
that code to the original URL. It should hold up under read-heavy production traffic
with a small number of extremely hot links.

## What you must cover

1. **APIs** — create a short link, resolve a short code, (optionally) delete and expire.
2. **Numbers** — QPS for reads and writes, storage per year, cache size and hit-rate
   assumption. Order of magnitude is enough, but say the arithmetic.
3. **Code generation** — how a short code is produced, how uniqueness is guaranteed, and
   what happens on collision or concurrent creation of the same long URL.
4. **Read path** — the exact hops from browser to redirect, with the consistency
   guarantee at each hop and the cache topology.
5. **Hot keys** — one code taking 500k rps. What melts, what protects the storage tier,
   and what you would monitor.
6. **Expiry and analytics** — how links expire without a herd, and how click counting
   stays off the critical path.

## How this is graded

| Dimension | What a strong candidate does |
| --- | --- |
| Requirements | Writes explicit functional + non-functional requirements and non-goals before components |
| Capacity | Defensible QPS/storage math that drives the design; notices a 10x error |
| Code generation | Picks a strategy with stated collision handling and idempotency semantics |
| Read path | Traces one write and one read end to end, naming caches and consistency |
| Failure | Describes hot-key and storage-failure degradation with specific mitigations |
| Communication | Structures the answer, invites correction, and does not ramble |

## Traps

- Dismissing enumeration resistance before deciding whether short codes are secret.
- Putting analytics on the redirect path and calling it "async" without a queue boundary.
- Choosing a counter-based code generator without saying what happens when the counter
  service is unavailable.
- Forgetting that a just-created link must resolve immediately for its creator.

## Non-goals

No user accounts, no custom domains, no abuse detection beyond a single sentence.
