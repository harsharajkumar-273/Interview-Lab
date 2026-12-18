"""Feature flag service - YOUR IMPLEMENTATION GOES HERE.

Read spec.md for the full contract. The adapter talks to this class; you are
free to restructure it (add files, split modules) as long as `dispatch` in
adapter.py keeps working.

Design questions worth answering in a comment (and out loud, to the
interviewer) before you write code:
  1. What exactly makes a bucket "deterministic", and what must it NOT depend on?
  2. Where does the lock go, and what should stay outside it?
  3. What is the precedence between rules and the rollout percentage?
"""
from __future__ import annotations

import threading
from typing import Any, Iterable


class FeatureFlagService:
    BUCKETS = 100

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._flags: dict[str, Any] = {}
        self._assignments = 0
        self._users: set[str] = set()

    # ------------------------------------------------------------------ writes
    def create_flag(
        self,
        key: str,
        rollout_percent: int = 0,
        rules: Iterable[dict[str, Any]] | None = None,
    ) -> None:
        """Validate and register a flag. Raise on invalid input or duplicate key."""
        # TODO: validate key / rollout_percent, parse rules, store under the lock.
        raise NotImplementedError("create_flag is not implemented yet")

    def update_rollout(self, key: str, rollout_percent: int) -> None:
        """Change the rollout percentage of an existing flag."""
        # TODO: validate, then update under the lock. Unknown key must raise.
        raise NotImplementedError("update_rollout is not implemented yet")

    # ---------------------------------------------------------------- evaluate
    def assign(
        self,
        user_id: str,
        flag_key: str,
        attributes: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Return {"on": bool, "bucket": int, "reason": "rule"|"rollout"|"unknown_flag"}."""
        # TODO: audit counters, unknown-flag path, rule evaluation, rollout threshold.
        raise NotImplementedError("assign is not implemented yet")

    @staticmethod
    def bucket_for(flag_key: str, user_id: str) -> int:
        """Pure, deterministic mapping from (flagKey, userId) to [0, 100).

        Hint: any well-distributed hash works - the suite asserts distribution
        uniformity, stability and independence from other flags, never literal
        bucket values.
        """
        raise NotImplementedError("bucket_for is not implemented yet")

    # -------------------------------------------------------------------- audit
    def audit(self) -> dict[str, int]:
        """Return {"assignments": calls so far, "distinctUsers": unique userIds}."""
        raise NotImplementedError("audit is not implemented yet")
