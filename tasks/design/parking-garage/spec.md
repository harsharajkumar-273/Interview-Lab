# Design a Parking Garage

**Round:** system design · **Level:** entry level (new grad / early career) · **Time budget:** 30 min
**Format:** discussion — the interviewer asks, you explain out loud

---

## This is an entry-level round

You are not being asked for a planet-scale system. You are being asked to show that you can
turn a familiar problem into a clean object model, define the rules precisely, and talk about
failure honestly. **A small correct design scores better than a big incomplete one.**

## The prompt

Design a multi-floor parking garage. Cars drive in, get assigned a spot that fits them, stay
for a while, and pay on the way out.

## What you must cover

1. **Entities** — garage, floor, spot, vehicle, ticket. Say how they relate.
2. **Entry** — how a spot is chosen, what the ticket contains, what happens when the lot is full.
3. **Exit** — how the spot is freed and how the fee is computed.
4. **Two cars, one spot** — what stops both from taking it.
5. **Rules as data** — how you would add a new vehicle type without rewriting the logic.

## How this is graded at entry level

| Dimension | What an entry-level hire does |
| --- | --- |
| Requirements | Restates the problem and asks 2-3 questions before designing |
| Model | Names the entities and relationships; no missing noun |
| Rules | Assignment rule is explicit; the full-lot path exists |
| Basics | Correct enter/exit flow; no spot lost or double-assigned |
| Communication | Explains simply, accepts interruptions, does not hide behind jargon |

You are **not** graded on: multi-region, sharding, queues you do not need, or a
microservice split. If you bring them up, expect to be asked to justify or drop them.

## Traps that cost points at this level

- Jumping to database tables before naming the objects.
- No behaviour when the lot is full ("it returns an error" without saying which).
- Ignoring that two arrivals can see the same free spot.
- Over-engineering: three services and a message queue for one building.
- Forgetting that the exit flow must free the spot, not just charge money.

## Non-goals

Lost tickets, reservations, EV charging, valet. Say so and move on.
