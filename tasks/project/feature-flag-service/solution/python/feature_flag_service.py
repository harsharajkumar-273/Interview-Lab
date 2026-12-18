"""Reference solution - deterministic feature flag service (Python).

Design notes an interviewer would want to hear out loud:
  * bucketing is a pure static function of (flagKey, userId): no state, no lock,
    no randomness, so it is free to run on every request and trivially cacheable;
  * rules are evaluated in array order before any rollout threshold;
  * the mutable flag table is guarded by one lock, held only for short reads;
  * assign() records an audit entry exactly once per call.
"""
from __future__ import annotations

import hashlib
import threading
from dataclasses import dataclass, field
from typing import Any, Iterable


@dataclass(frozen=True)
class Rule:
    attribute: str
    operator: str
    values: tuple[str, ...]
    result: str

    def matches(self, attributes: dict[str, Any]) -> bool:
        if self.attribute not in attributes or attributes[self.attribute] is None:
            return False
        actual = str(attributes[self.attribute])
        if self.operator == "in":
            return actual in self.values
        if self.operator == "not_in":
            return actual not in self.values
        if self.operator == "equals":
            return bool(self.values) and actual == self.values[0]
        raise ValueError(f"unsupported operator: {self.operator}")


@dataclass
class Flag:
    key: str
    rollout_percent: int
    rules: list[Rule] = field(default_factory=list)


class FeatureFlagService:
    BUCKETS = 100

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._flags: dict[str, Flag] = {}
        self._assignments = 0
        self._users: set[str] = set()

    # ------------------------------------------------------------------ writes
    def create_flag(
        self,
        key: str,
        rollout_percent: int = 0,
        rules: Iterable[dict[str, Any]] | None = None,
    ) -> None:
        if not isinstance(key, str) or not key.strip():
            raise ValueError("flag key must be a non-empty string")
        rollout = self._validate_rollout(rollout_percent)
        parsed = [self._parse_rule(raw) for raw in (rules or [])]
        with self._lock:
            if key in self._flags:
                raise ValueError(f"flag already exists: {key}")
            self._flags[key] = Flag(key=key, rollout_percent=rollout, rules=parsed)

    def update_rollout(self, key: str, rollout_percent: int) -> None:
        rollout = self._validate_rollout(rollout_percent)
        with self._lock:
            flag = self._flags.get(key)
            if flag is None:
                raise KeyError(f"unknown flag: {key}")
            flag.rollout_percent = rollout

    # ---------------------------------------------------------------- evaluate
    def assign(
        self,
        user_id: str,
        flag_key: str,
        attributes: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        with self._lock:
            self._assignments += 1
            self._users.add(str(user_id))
            flag = self._flags.get(flag_key)
            rules = list(flag.rules) if flag else ()
            rollout = flag.rollout_percent if flag else 0

        if flag is None:
            return {"on": False, "bucket": -1, "reason": "unknown_flag"}

        bucket = self.bucket_for(flag_key, user_id)
        for rule in rules:
            if rule.matches(attributes or {}):
                return {"on": rule.result == "on", "bucket": bucket, "reason": "rule"}
        return {"on": bucket < rollout, "bucket": bucket, "reason": "rollout"}

    @staticmethod
    def bucket_for(flag_key: str, user_id: str) -> int:
        """Pure function: same inputs always yield the same bucket in [0, 100)."""
        digest = hashlib.sha256(f"{flag_key}\x00{user_id}".encode("utf-8")).digest()
        return int.from_bytes(digest[:4], "big") % FeatureFlagService.BUCKETS

    # -------------------------------------------------------------------- audit
    def audit(self) -> dict[str, int]:
        with self._lock:
            return {"assignments": self._assignments, "distinctUsers": len(self._users)}

    # ------------------------------------------------------------------ helpers
    @staticmethod
    def _validate_rollout(value: Any) -> int:
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise ValueError(f"rolloutPercent must be a number between 0 and 100, got {value!r}")
        if value < 0 or value > 100:
            raise ValueError(f"rolloutPercent must be between 0 and 100, got {value}")
        return int(value)

    @staticmethod
    def _parse_rule(raw: dict[str, Any]) -> Rule:
        if not isinstance(raw, dict):
            raise ValueError("each rule must be an object")
        attribute = raw.get("attribute")
        operator = raw.get("operator", "in")
        values = raw.get("values") or []
        result = raw.get("result", "on")
        if not attribute:
            raise ValueError("rule.attribute is required")
        if operator not in ("in", "not_in", "equals"):
            raise ValueError(f"unsupported operator: {operator}")
        if result not in ("on", "off"):
            raise ValueError(f"rule.result must be 'on' or 'off', got {result!r}")
        return Rule(attribute=str(attribute), operator=operator, values=tuple(str(v) for v in values), result=result)
