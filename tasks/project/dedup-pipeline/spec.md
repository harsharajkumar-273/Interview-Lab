# Collision-Safe File Deduplication Pipeline

**Round:** project / systems coding · **Level:** L4 · **Time budget:** 70 min
**Languages:** Python, JavaScript, Java, C++

---

## Context

A file sync service receives the same bytes from a hundred thousand clients. Storing
them once is the entire business model; storing them twice is a bill you cannot pay;
**merging two files that merely hashed to the same value is a data-loss incident with
a legal department attached.**

You are building the ingest core of a content-addressed store: a blob table, a
permanent client-id → blob map, and the counters the billing team reconciles every
night. The interesting part is not the happy path. It is what happens when the hash
you use is cheaper than the hash you wanted.

## The contract you must implement

The harness talks to your code through one entry point (already wired in `adapter.*`):

```text
dispatch(op: string, args: object) -> object
```

| op | args | returns |
| --- | --- | --- |
| `_reset` | `{}` | anything. Clear **all** state and restore the `strong` hash. Called before every case. |
| `set_hash` | `{strategy}` | `{strategy}`. Selects the active hash function (see below). |
| `ingest` | `{id, content}` | `{stored: bool, hash: string, canonicalId: string}`. Raises on invalid input. |
| `ingest_batch` | `{items: [{id, content}]}` | `{accepted: int, rejected: int, rejectedIndexes: [int]}` |
| `lookup` | `{id}` | `{content: string \| null, canonicalId: string \| null}` |
| `stats` | `{}` | `{uniqueBlobs: int, uniqueBytes: int, totalIngested: int, dedupRatio: number}` |
| `_audit` | `{}` | `{uniqueBlobs: int, ids: int, collisions: int, rejections: int}` |

> Your real implementation belongs in the pipeline file (`dedup_pipeline.py` etc.).
> `adapter.*` stays a thin translation layer — interviewers read it.
> Unknown extra argument fields (the concurrency harness injects `thread`) must be ignored.

## Hashing

The hash function takes the **UTF-8 bytes** of `content` and returns a string.

- `strategy: "strong"` — any deterministic, collision-resistant function you like
  (`sha256` hex is the obvious choice). The suite never asserts a literal hash
  value; it only asserts that identical content hashes identically and that a small
  set of different sample contents does not all collide.
- `strategy: "weak"` — **fully specified**: the hash is the decimal string of the
  content's UTF-8 byte length. `"alpha"` → `"5"`, `"héllo"` → `"6"`. This is how the
  suite manufactures collisions: *every* content of the same byte length shares a hash.

The hash is an **index, not an identity**. Two items with the same hash and different
bytes are two different blobs. That is the whole point of the exercise.

`set_hash` raises if the strategy is neither `"strong"` nor `"weak"` (message contains
`strategy`), and raises if any blob is already stored (message contains `state`) —
rehashing an existing store is out of scope.

## canonicalId

`canonicalId` identifies the **bytes**. It is opaque to the client — any non-empty
string is fine — but it must satisfy:

- byte-identical content, ingested under any id and any hash strategy → the same `canonicalId`;
- byte-different content → a different `canonicalId`, **even when the hashes are equal**.

## The counters

`stats` and `_audit` are always derived from the current state (never cached
approximations), and every number is exact:

| field | definition |
| --- | --- |
| `uniqueBlobs` | number of distinct byte-identical contents stored |
| `uniqueBytes` | sum of the UTF-8 **byte** lengths of those distinct contents |
| `totalIngested` | number of accepted items — every successful `ingest` call and every accepted batch item, repeats included |
| `dedupRatio` | `totalIngested == 0 ? 0 : (totalIngested - uniqueBlobs) / totalIngested` |
| `ids` | number of id → blob mappings recorded |
| `collisions` | number of accepted items that created a **new** blob while the active hash already had at least one stored blob — i.e. the hash matched and the bytes did not |
| `rejections` | number of rejected items (single calls *and* batch items), cumulative |

Note the trap in `uniqueBytes`: it is bytes, not characters. `"héllo"` is 6, not 5.

## The per-item rules

`ingest` validates, in this order:

| field | rule | error message contains |
| --- | --- | --- |
| `id` | string of 1–64 characters drawn from `A-Z a-z 0-9 _ -` | `id` |
| `content` | string, at most **256** UTF-8 bytes | `content` |
| `id` | not already mapped to **different** content | `id` |

A rejected item must leave the blob table, the id map, `uniqueBytes` and
`totalIngested` **untouched**. Only `rejections` moves.

`ingest_batch` applies the same rules to each item and must not let one bad item
abort the batch: accepted items stay stored, rejected items are reported by index.

## Threading

`ingest` may be called from several threads at once with the same content, the same
id, or both. Every read-modify-write in the ingest path (blob insert, id insert,
counters) must be safe, and the final state must be identical to the sequential
result: one blob, one mapping, exact counters.

## What is graded

| Dimension | What the hidden suite checks |
| --- | --- |
| Deduplication | identical content under different ids collapses to one blob and one `canonicalId` |
| Collision safety | with the forced weak hash, same-length different contents stay **separate** (weighted x3) |
| Byte accounting | `uniqueBytes` counts UTF-8 bytes, not characters |
| Idempotency | re-ingesting the same id + content is a no-op apart from `totalIngested` |
| Conflict handling | re-using an id with different content raises and changes nothing |
| Error isolation | batch with malformed / oversized items keeps the good ones and leaves no residue |
| Statistics | exact `uniqueBlobs` / `uniqueBytes` / `totalIngested` / `dedupRatio` after mixed workloads |
| Concurrency | 8 threads x 25 identical ingests → exactly one blob, one mapping, exact counts |

## Non-goals

No persistence, no network, no rehashing on strategy change, no eviction, no
streaming bodies. In-memory state is correct for this round; the follow-up questions
explore what breaks when the blob bytes live somewhere else.

## Traps that reward careful reading

1. **Hash equality is not byte equality.** The weak strategy guarantees collisions
   between every pair of same-length contents. If your canonical id, your blob key or
   your dedup decision is the hash, you merge `alpha` and `bravo` and the suite says
   so loudly.
2. **`stored` is about the mapping, not the blob.** A brand-new id pointing at an
   existing blob is `stored: true`.
3. **Rejections move exactly one counter.** If a rejected item bumped
   `totalIngested`, every ratio downstream is wrong.
4. **`uniqueBytes` is bytes.** JavaScript `str.length` and Python `len(str)` both lie
   about `"héllo"`.
