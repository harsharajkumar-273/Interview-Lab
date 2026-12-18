"""Reference solution - reservation service with detect / repair / prevent (Python).

Design notes an interviewer would want to hear:

  * the reservation set is the source of truth and the ledger is a cache of it, so
    every repair rewrites the ledger and never edits a reservation to match it;
  * detection and repair are separate functions over the same read model, which is
    what makes a dry run a genuine preview: `repair` builds the plan against a copy
    and only commits it when `dryRun` is false;
  * the repair order is duplicates -> orphans -> oversell eviction -> reconcile.
    Any other order leaves a ledger reconciled against a quantity the same pass is
    about to change, and "repair twice reports nothing" stops being true;
  * oversell eviction is newest-first (last booking in, first booking out), which is
    both a defensible product policy and deterministic under ties;
  * idempotency caches the *response*, not a flag: a replay returns the original
    `committed` value and never moves the ledger;
  * one lock covers the whole reserve path, so the capacity check and the append are
    a single read-modify-write and 8 threads cannot oversell 10 units.
"""
from __future__ import annotations

import threading
from dataclasses import dataclass
from typing import Any, Iterable

ISSUE_TYPES = (
    "double_booked",
    "ledger_mismatch",
    "orphaned_reservation",
    "duplicate_idempotency_key",
    "invalid_reservation",
)
RELEASING_ACTIONS = frozenset(
    ("drop_duplicate_reservation", "release_orphaned_reservation", "release_reservation")
)


@dataclass(frozen=True)
class Reservation:
    id: str
    sku: str
    qty: int
    created_at: int


class ReservationService:
    def __init__(self) -> None:
        self._lock = threading.RLock()
        # The catalog the service is deployed with, so the reserve path is usable
        # before load_state is ever called. load_state replaces it outright.
        self._inventory: dict[str, dict[str, int]] = {
            "sku-chair": {"onHand": 10, "reserved": 0},
            "sku-desk": {"onHand": 4, "reserved": 0},
        }
        self._reservations: list[Reservation] = []
        self._quarantined: list[int] = []
        self._replay: dict[str, dict[str, Any]] = {}
        self._clock = 1
        self._accepted = 0
        self._rejected = 0
        self._replayed = 0
        self._auto = 0

    # --------------------------------------------------------------------- load
    def load_state(self, reservations: Any, inventory: Any) -> dict[str, Any]:
        parsed_inventory = self._parse_inventory(inventory)
        if not isinstance(reservations, (list, tuple)):
            raise ValueError("reservations must be an array of reservation records")

        records: list[Reservation] = []
        quarantined: list[int] = []
        for index, raw in enumerate(reservations):
            status, record = self._classify(raw)
            if status is None:
                quarantined.append(index)
            elif status == "confirmed":
                records.append(record)

        clock = max((record.created_at for record in records), default=0) + 1
        with self._lock:
            self._inventory = parsed_inventory
            self._reservations = records
            self._quarantined = quarantined
            self._replay = {}
            self._accepted = self._rejected = self._replayed = 0
            self._auto = 0
            self._clock = max(clock, 1)
        return {"ok": True, "reservations": len(records), "inventory": len(parsed_inventory)}

    # ------------------------------------------------------------------- detect
    def audit(self) -> dict[str, Any]:
        with self._lock:
            issues: list[dict[str, Any]] = []

            counts: dict[str, int] = {}
            for record in self._reservations:
                counts[record.id] = counts.get(record.id, 0) + 1
            for reservation_id, count in counts.items():
                if count > 1:
                    issues.append(
                        {"type": "duplicate_idempotency_key", "reservationId": reservation_id, "count": count}
                    )

            for index in self._quarantined:
                issues.append({"type": "invalid_reservation", "index": index})

            for record in self._reservations:
                if record.sku not in self._inventory:
                    issues.append({"type": "orphaned_reservation", "reservationId": record.id})

            for sku in sorted(self._inventory):
                committed = self._committed(sku)
                entry = self._inventory[sku]
                if entry["reserved"] != committed:
                    issues.append(
                        {
                            "type": "ledger_mismatch",
                            "sku": sku,
                            "recorded": entry["reserved"],
                            "expected": committed,
                        }
                    )
                if committed > entry["onHand"]:
                    issues.append(
                        {
                            "type": "double_booked",
                            "sku": sku,
                            "committed": committed,
                            "onHand": entry["onHand"],
                        }
                    )

            issues.sort(key=_issue_key)
            summary = {name: 0 for name in ISSUE_TYPES}
            for issue in issues:
                summary[issue["type"]] += 1
            return {"issues": issues, "summary": summary}

    # ------------------------------------------------------------------- repair
    def repair(self, dry_run: bool) -> dict[str, Any]:
        with self._lock:
            # Plan against a copy: a dry run cannot mutate anything because it never
            # touches the committed state at all.
            inventory = {sku: dict(entry) for sku, entry in self._inventory.items()}
            records = list(self._reservations)
            actions = self._plan_repair(inventory, records)

            result = {
                "repaired": 0 if dry_run else len(actions),
                "skipped": len(self._quarantined),
                "actions": sorted(actions, key=_action_key),
            }
            if dry_run:
                return result

            self._inventory = inventory
            self._reservations = records
            for action in actions:
                if action["type"] in RELEASING_ACTIONS:
                    # A released reservation is no longer a response this process can
                    # replay; leaving the cache entry would resurrect it.
                    self._replay.pop(action["reservationId"], None)
            return result

    def _plan_repair(
        self, inventory: dict[str, dict[str, int]], records: list[Reservation]
    ) -> list[dict[str, Any]]:
        actions: list[dict[str, Any]] = []

        # 1. Duplicate idempotency keys: keep the first occurrence, drop the rest.
        seen: set[str] = set()
        kept: list[Reservation] = []
        for record in records:
            if record.id in seen:
                actions.append({"type": "drop_duplicate_reservation", "reservationId": record.id})
                continue
            seen.add(record.id)
            kept.append(record)
        records[:] = kept

        # 2. Orphans point at a SKU that no longer exists: release them.
        kept = []
        for record in records:
            if record.sku not in inventory:
                actions.append({"type": "release_orphaned_reservation", "reservationId": record.id})
                continue
            kept.append(record)
        records[:] = kept

        # 3. Oversell: release newest first until the SKU fits.
        for sku in sorted(inventory):
            on_hand = inventory[sku]["onHand"]
            committed = sum(record.qty for record in records if record.sku == sku)
            while committed > on_hand:
                victims = [record for record in records if record.sku == sku]
                victim = max(victims, key=lambda record: (record.created_at, record.id))
                records.remove(victim)
                committed -= victim.qty
                actions.append({"type": "release_reservation", "reservationId": victim.id})

        # 4. Reconcile the ledger against the reservation set we just repaired.
        for sku in sorted(inventory):
            committed = sum(record.qty for record in records if record.sku == sku)
            if inventory[sku]["reserved"] != committed:
                inventory[sku]["reserved"] = committed
                actions.append({"type": "reconcile_ledger", "sku": sku})

        return actions

    # ------------------------------------------------------------------ reserve
    def reserve(self, sku: Any, qty: Any, reservation_id: Any = None) -> dict[str, Any]:
        sku = _validate_sku(sku)
        qty = _validate_qty(qty)
        if reservation_id is not None:
            reservation_id = _validate_key(reservation_id)

        with self._lock:
            if reservation_id is not None:
                cached = self._replay.get(reservation_id)
                if cached is not None:
                    if cached["sku"] != sku or cached["qty"] != qty:
                        raise ValueError(
                            f"reservationId {reservation_id!r} was already used for a different request"
                        )
                    self._replayed += 1
                    return dict(cached)
                if any(record.id == reservation_id for record in self._reservations):
                    raise ValueError(f"reservationId {reservation_id!r} already exists in the ledger")

            committed = self._committed(sku)
            if sku not in self._inventory:
                self._rejected += 1
                return _rejection("unknown_sku", reservation_id, sku, qty, 0)
            if committed + qty > self._inventory[sku]["onHand"]:
                self._rejected += 1
                return _rejection("insufficient_inventory", reservation_id, sku, qty, committed)

            new_id = reservation_id if reservation_id is not None else self._next_id()
            self._reservations.append(Reservation(new_id, sku, qty, self._clock))
            self._clock += 1
            self._inventory[sku]["reserved"] += qty
            self._accepted += 1
            response = {
                "accepted": True,
                "reason": "reserved",
                "reservationId": new_id,
                "sku": sku,
                "qty": qty,
                "committed": committed + qty,
            }
            if reservation_id is not None:
                self._replay[reservation_id] = dict(response)
            return response

    # -------------------------------------------------------------------- clock
    def advance_clock(self, ticks: Any) -> dict[str, int]:
        if isinstance(ticks, bool) or not isinstance(ticks, int) or ticks < 0:
            raise ValueError(f"ticks must be a non-negative integer, got {ticks!r}")
        with self._lock:
            self._clock += ticks
            return {"clock": self._clock}

    # -------------------------------------------------------------------- state
    def state(self) -> dict[str, Any]:
        with self._lock:
            return {
                "inventory": [
                    {"sku": sku, "onHand": entry["onHand"], "reserved": entry["reserved"]}
                    for sku, entry in sorted(self._inventory.items())
                ],
                "reservations": [
                    {"id": record.id, "sku": record.sku, "qty": record.qty, "createdAt": record.created_at}
                    for record in sorted(self._reservations, key=lambda record: record.id)
                ],
                "quarantined": list(self._quarantined),
                "counters": {
                    "accepted": self._accepted,
                    "rejected": self._rejected,
                    "replayed": self._replayed,
                },
            }

    # ------------------------------------------------------------------ helpers
    def _committed(self, sku: str) -> int:
        return sum(record.qty for record in self._reservations if record.sku == sku)

    def _next_id(self) -> str:
        while True:
            self._auto += 1
            candidate = f"auto-{self._auto}"
            if all(record.id != candidate for record in self._reservations):
                return candidate

    @staticmethod
    def _parse_inventory(inventory: Any) -> dict[str, dict[str, int]]:
        if not isinstance(inventory, dict):
            raise ValueError("inventory must be an object of sku -> {onHand, reserved}")
        parsed: dict[str, dict[str, int]] = {}
        for sku, entry in inventory.items():
            if not isinstance(sku, str) or not sku or not isinstance(entry, dict):
                raise ValueError(f"inventory entry for {sku!r} must be an object with onHand and reserved")
            on_hand = entry.get("onHand")
            reserved = entry.get("reserved")
            for value in (on_hand, reserved):
                if isinstance(value, bool) or not isinstance(value, int) or value < 0:
                    raise ValueError(
                        f"inventory entry {sku!r} must have non-negative integer onHand and reserved"
                    )
            parsed[sku] = {"onHand": on_hand, "reserved": reserved}
        return parsed

    @staticmethod
    def _classify(raw: Any) -> tuple[str | None, Reservation | None]:
        """("invalid" -> None,None) | ("released", None) | ("confirmed", record)."""
        if not isinstance(raw, dict):
            return None, None
        reservation_id = raw.get("id")
        sku = raw.get("sku")
        qty = raw.get("qty")
        status = raw.get("status")
        created_at = raw.get("createdAt")
        if not isinstance(reservation_id, str) or not reservation_id:
            return None, None
        if not isinstance(sku, str) or not sku:
            return None, None
        if isinstance(qty, bool) or not isinstance(qty, int) or qty <= 0:
            return None, None
        if status not in ("confirmed", "released"):
            return None, None
        if isinstance(created_at, bool) or not isinstance(created_at, int) or created_at < 0:
            return None, None
        if status == "released":
            return "released", None
        return "confirmed", Reservation(reservation_id, sku, qty, created_at)


def _issue_key(issue: dict[str, Any]) -> tuple[str, Any]:
    return (issue["type"], issue.get("sku", issue.get("reservationId", issue.get("index", 0))))


def _action_key(action: dict[str, Any]) -> tuple[str, str]:
    return (action["type"], action.get("sku", action.get("reservationId", "")))


def _rejection(reason: str, reservation_id: Any, sku: str, qty: int, committed: int) -> dict[str, Any]:
    return {
        "accepted": False,
        "reason": reason,
        "reservationId": reservation_id,
        "sku": sku,
        "qty": qty,
        "committed": committed,
    }


def _validate_sku(sku: Any) -> str:
    if not isinstance(sku, str) or not sku:
        raise ValueError(f"sku must be a non-empty string, got {sku!r}")
    return sku


def _validate_qty(qty: Any) -> int:
    if isinstance(qty, bool) or not isinstance(qty, int) or qty < 1:
        raise ValueError(f"qty must be an integer >= 1, got {qty!r}")
    return qty


def _validate_key(reservation_id: Any) -> str:
    if not isinstance(reservation_id, str) or not reservation_id:
        raise ValueError(f"reservationId must be a non-empty string, got {reservation_id!r}")
    return reservation_id
