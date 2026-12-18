# Reservation Service: Detect, Repair and Prevent State Inconsistency

**Round:** project / systems coding · **Level:** L5 · **Time budget:** 90 min
**Languages:** Python, JavaScript, Java, C++

---

## Context

Your inventory service keeps two things that must always agree: the **reservation
set** (who booked what, and when) and the **ledger** (how many units each SKU has
committed). In a healthy system the ledger is just `sum(active reservation quantities
per SKU)`. In production it is not, because a crash between two writes, a retried
request that was applied twice, a SKU delete that left orphan rows, or a manual
hotfix all leave the two disagreeing.

Your job is the reconciler, and it has three parts that interviewers will push on
separately:

1. **Detect** — given a dirty state, enumerate every inconsistency, with stable type
   strings and no duplicates.
2. **Repair** — fix them once, deterministically, with a dry run that is a *true
   preview* (identical plan, zero mutation) and a second run that reports nothing.
3. **Prevent** — make `reserve()` idempotent on its idempotency key and impossible to
   oversell, even when 8 threads hit the same SKU at once.

## The contract you must implement

The harness talks to your code through one entry point (already wired in `adapter.*`):

```text
dispatch(op: string, args: object) -> object
```

| op | args | returns |
| --- | --- | --- |
| `_reset` | `{}` | anything. Drop all reservations, zero the counters, reset the clock to 1 and restore the **bootstrap catalog** (below). Called before every case. |
| `load_state` | `{reservations, inventory}` | `{ok: true, reservations: int, inventory: int}` — counts of stored confirmed reservations and SKUs. |
| `audit_state` | `{}` | `{issues: [...], summary: {...}}` — never mutates. |
| `repair` | `{dryRun: bool}` | `{repaired: int, skipped: int, actions: [...]}` |
| `reserve` | `{sku, qty, reservationId?}` | `{accepted: bool, reason: string, reservationId: string \| null, sku, qty, committed: int}` |
| `advance_clock` | `{ticks}` | `{clock: int}` — the injectable clock. Never sleep; never read the wall clock. |
| `_state` | `{}` | the canonical snapshot below. |

> Your real implementation belongs in the service file (`reservation_service.py`
> etc.). `adapter.*` stays a thin translation layer — interviewers read it.
> Unknown extra argument fields (the concurrency harness injects `thread`) must be ignored.

## The bootstrap catalog

A freshly constructed service is deployed with a small catalog, so `reserve()` is
usable before any `load_state` call (the concurrency cases rely on this: the harness
runs its pre-case reset, not a setup step):

| sku | onHand | reserved |
| --- | --- | --- |
| `sku-chair` | 10 | 0 |
| `sku-desk` | 4 | 0 |

`load_state` replaces the catalog outright — the bootstrap SKUs are gone unless you
load them back. `_reset` restores the catalog along with an empty reservation set,
zeroed counters and the clock at 1.

## Input shapes

```json
load_state {
  "inventory": { "sku-a": { "onHand": 5, "reserved": 9 } },
  "reservations": [
    { "id": "r1", "sku": "sku-a", "qty": 4, "status": "confirmed", "createdAt": 100 }
  ]
}
```

- `inventory` — object of SKU → `{onHand, reserved}`. Both must be integers ≥ 0;
  otherwise `load_state` raises with a message containing `inventory`.
- `reservations` — array. It must be an array (message contains `reservations`), but
  individual records are **not** validated up front: a broken record is quarantined
  and reported, never silently dropped and never repaired by guesswork.
- A record is **valid** when: `id` is a non-empty string, `sku` is a non-empty
  string, `qty` is an integer > 0, `status` is `"confirmed"` or `"released"`, and
  `createdAt` is an integer ≥ 0. Everything else is a quarantined record.
- `status: "released"` records are valid but inactive: they contribute nothing and
  are not stored.

## `_state` — the canonical snapshot

This is the shape every state assertion uses, so it must be exact:

```json
{
  "inventory":    [{ "sku": "sku-a", "onHand": 5, "reserved": 4 }],              // sorted by sku
  "reservations": [{ "id": "r1", "sku": "sku-a", "qty": 4, "createdAt": 100 }],  // confirmed only, sorted by id
  "quarantined":  [1],                                                          // original array indexes, ascending
  "counters":     { "accepted": 0, "rejected": 0, "replayed": 0 }
}
```

Reservations sharing an id keep their load order (use a stable sort).

## Detection: the issue types

`audit_state` returns `{issues, summary}`. `summary` **always** carries all five keys,
zero included:

```json
"summary": {
  "double_booked": 0, "ledger_mismatch": 0, "orphaned_reservation": 0,
  "duplicate_idempotency_key": 0, "invalid_reservation": 0
}
```

| type | when | fields (exactly these) |
| --- | --- | --- |
| `double_booked` | `committed > onHand` for a SKU | `{type, sku, committed, onHand}` |
| `ledger_mismatch` | `inventory[sku].reserved != committed` | `{type, sku, recorded, expected}` |
| `orphaned_reservation` | a confirmed reservation whose `sku` is not in `inventory` | `{type, reservationId}` |
| `duplicate_idempotency_key` | more than one confirmed reservation shares an `id` | `{type, reservationId, count}` |
| `invalid_reservation` | a quarantined record | `{type, index}` |

`committed` is the sum of `qty` over **all** confirmed reservations of that SKU —
including duplicates, because the reservation set is the source of truth and it
really does say those units twice. A SKU can be both `double_booked` and
`ledger_mismatch`; they are independent facts.

`issues` is ordered by `type` ascending, then by the identifying field ascending
(`sku` for the first two, `reservationId` for the next two, `index` for the last).

## Repair

```json
repair { "dryRun": true }  ->  { "repaired": 0, "skipped": 1, "actions": [ ... ] }
repair { "dryRun": false } ->  { "repaired": 3, "skipped": 1, "actions": [ ... ] }
```

| action | when | fields |
| --- | --- | --- |
| `drop_duplicate_reservation` | duplicate id: keep the **first** occurrence, drop the rest | `{type, reservationId}` |
| `release_orphaned_reservation` | reservation points at a SKU that does not exist | `{type, reservationId}` |
| `release_reservation` | over-committed SKU: release **newest first** (`createdAt` descending, ties by larger id) until `committed <= onHand` | `{type, reservationId}` |
| `reconcile_ledger` | `inventory[sku].reserved != committed` after the steps above | `{type, sku}` |

Rules that the suite actually checks:

- **Apply order**: duplicates → orphans → oversell eviction → ledger reconcile. Doing
  it in another order leaves work for a second pass.
- **Report order**: `actions` is sorted by `type` ascending, then by target
  (`sku` / `reservationId`) ascending. The eviction order is a policy, not the array order.
- `repaired` equals `actions.length` for a real run and is **0** for a dry run.
- `skipped` is the number of `invalid_reservation` issues. Those records are never
  touched.
- A dry run mutates nothing at all — build the plan against a copy, then commit it.
- Running repair twice must report `repaired: 0` and `actions: []` the second time,
  because a complete pass leaves a consistent state.
- Releasing a reservation also drops its idempotency cache entry: a released id is
  not a response this process can still replay.

## `reserve()`

`reserve {sku, qty, reservationId?}` validates in this order — a failure raises and
changes nothing:

| field | rule | message contains |
| --- | --- | --- |
| `sku` | non-empty string | `sku` |
| `qty` | integer ≥ 1 (a float like `1.5` is not an integer) | `qty` |
| `reservationId` | when present: non-empty string | `reservationId` |

Then, under one lock:

1. **Replay.** If `reservationId` was already used by an accepted `reserve`, return
   the stored response **verbatim** (same `committed` value as the first call) and
   count a replay. If the retry asks for a different `sku` or `qty`, raise with a
   message containing `reservationId`.
2. **Id from the ledger.** If the id belongs to a reservation that came from
   `load_state`, raise with a message containing `reservationId` — that ledger entry
   is not a response this process can replay.
3. **Unknown SKU.** `{accepted: false, reason: "unknown_sku", ..., committed: 0}`.
4. **Capacity.** If `committed + qty > onHand`:
   `{accepted: false, reason: "insufficient_inventory", ..., committed}` — the
   current committed total. Rejections are **not** cached.
5. **Accept.** Append the reservation with `createdAt = clock`, advance the clock,
   add `qty` to the SKU's `reserved` ledger, and return
   `{accepted: true, reason: "reserved", reservationId: <key or a generated unique id>, sku, qty, committed: committed + qty}`
   where `committed` is the new total. Cache the response when a key was supplied.

`counters` counts what happened: `accepted` = reservations created, `rejected` =
answered rejections (`unknown_sku` or `insufficient_inventory`), `replayed` =
responses served from the idempotency cache. `load_state` resets them.

Accepted reservations keep the ledger consistent by construction, so a healthy
service never reports a `ledger_mismatch` of its own making.

## The clock

`createdAt` never comes from the wall clock. The service owns a logical clock that
starts at **1**; `load_state` seeds it to `max(valid createdAt) + 1`; `advance_clock
{ticks}` adds `ticks` (integer ≥ 0, else raise with a message containing `ticks`);
each accepted reservation stamps the current value and advances the clock by one.

## What is graded

| Dimension | What the hidden suite checks |
| --- | --- |
| Detection | every class found on a dirty fixture, exact type strings, exact ordering |
| Purity | `audit_state` and a dry run leave `_state` byte-identical |
| Repair correctness | one pass fixes everything; the post-state matches exactly |
| Repair idempotency | the second run reports `repaired: 0` with an empty action list |
| Repair policy | newest-first eviction, minimal evictions, first-occurrence duplicate kept |
| Quarantine | invalid records are reported, skipped, and never guessed at |
| Idempotency | replays return the identical response and never double-book |
| Capacity | rejections are not cached; no oversell at capacity |
| Concurrency | 8 threads x 3 anonymous reserves on 10 units → committed exactly 10; 8 threads x 4 replays of one key → exactly one reservation |

## Non-goals

No persistence, no HTTP layer, no cancellation/refund API, no history or audit log of
past repairs, no multi-replica coordination. In-memory state is correct for this
round; the follow-up questions explore what breaks at scale.

## Traps that reward careful reading

1. **The reservation set is the truth, the ledger is a cache.** Repair never edits
   reservations to match the ledger.
2. **Order beats cleverness.** Drop duplicates *before* you reconcile, or the ledger
   you write is wrong and repair-twice is no longer a no-op.
3. **A dry run is a plan, not a rehearsal.** `repaired` is 0; `actions` is identical
   to what a real run would do; `_state` does not move.
4. **Idempotency is the response.** The replayed `committed` is the value from the
   first call, not a freshly computed one — cache the response, not the fact.
5. **`qty: 1.5` is not a quantity.** Integers only; a float must be rejected, not rounded.
