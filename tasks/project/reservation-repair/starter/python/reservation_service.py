"""Reservation service - YOUR IMPLEMENTATION GOES HERE.

Read spec.md for the full contract. The adapter talks to this class; you are free to
restructure it (add files, split modules) as long as `dispatch` in adapter.py keeps
working.

Design questions worth answering in a comment - and out loud to the interviewer -
before you write code:

  1. Which of the two structures is the source of truth, and which is a cache? Say it
     out loud: it decides the direction of every repair.
  2. What is the complete list of inconsistency classes, and what identifies each one
     in a stable, assertable way?
  3. How do you make "a dry run mutates nothing" true by construction rather than by
     remembering not to write anything?
  4. In what order must the repairs run so a second pass finds nothing to do?
  5. Where does the lock go so that the capacity check and the append are one
     read-modify-write?
"""
from __future__ import annotations

import threading
from typing import Any


class ReservationService:
    def __init__(self) -> None:
        self._lock = threading.RLock()
        # The catalog the service is deployed with, so reserve() is usable before any
        # load_state call (the concurrency cases rely on this).
        self._inventory: dict[str, dict[str, int]] = {
            "sku-chair": {"onHand": 10, "reserved": 0},
            "sku-desk": {"onHand": 4, "reserved": 0},
        }
        self._reservations: list[Any] = []   # hint: {id, sku, qty, createdAt}
        self._quarantined: list[int] = []    # hint: original indexes of invalid records
        self._replay: dict[str, dict[str, Any]] = {}
        self._clock = 1
        self._accepted = 0
        self._rejected = 0
        self._replayed = 0

    # --------------------------------------------------------------------- load
    def load_state(self, reservations: Any, inventory: Any) -> dict[str, Any]:
        """Replace the catalog and the reservation set; quarantine broken records."""
        # TODO: validate the inventory shape (raise, message contains "inventory"),
        #       require reservations to be an array, classify each record as
        #       confirmed / released / invalid, seed the clock, reset the counters.
        raise NotImplementedError("load_state is not implemented yet")

    # ------------------------------------------------------------------- detect
    def audit(self) -> dict[str, Any]:
        """{"issues": [...], "summary": {all five type counts}} - never mutates."""
        # TODO: duplicates, quarantined records, orphans, ledger drift, oversell.
        raise NotImplementedError("audit is not implemented yet")

    # ------------------------------------------------------------------- repair
    def repair(self, dry_run: bool) -> dict[str, Any]:
        """{"repaired", "skipped", "actions"} - plan on a copy, commit only if not dry_run."""
        raise NotImplementedError("repair is not implemented yet")

    # ------------------------------------------------------------------ reserve
    def reserve(self, sku: Any, qty: Any, reservation_id: Any = None) -> dict[str, Any]:
        """{"accepted", "reason", "reservationId", "sku", "qty", "committed"}."""
        # TODO: validate, replay the cached response, reject unknown SKUs, check
        #       capacity, then append the reservation and the ledger entry atomically.
        raise NotImplementedError("reserve is not implemented yet")

    # -------------------------------------------------------------------- clock
    def advance_clock(self, ticks: Any) -> dict[str, int]:
        """{"clock"} - the injectable logical clock. Never read the wall clock."""
        raise NotImplementedError("advance_clock is not implemented yet")

    # -------------------------------------------------------------------- state
    def state(self) -> dict[str, Any]:
        """{"inventory", "reservations", "quarantined", "counters"} - sorted, exact."""
        raise NotImplementedError("state is not implemented yet")
