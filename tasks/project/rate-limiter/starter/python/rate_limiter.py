"""Rate limiter - YOUR IMPLEMENTATION GOES HERE.

Read spec.md for the full contract. The adapter talks to this class; you are
free to restructure it (add files, split modules) as long as `dispatch` in
adapter.py keeps working.

Questions worth answering in a comment (and out loud) before you write code:
  1. Is the token balance an integer or a continuous number, and where does the
     remainder live between two calls?
  2. Which single read-modify-write must be indivisible, and what exactly should
     the lock cover?
  3. When is it safe to forget a key's bucket entirely?
"""
from __future__ import annotations

import threading
from typing import Any

DEFAULT_CAPACITY = 10
DEFAULT_REFILL_PER_SECOND = 1.0
IDLE_TTL_MS = 60_000


class RateLimiter:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._now_ms = 0
        # Suggested shape: key -> (capacity, refillPerSecond) and
        # key -> mutable bucket state. Replace them if you prefer.
        self._policies: dict[str, Any] = {}
        self._buckets: dict[str, Any] = {}

    # ------------------------------------------------------------------- clock
    def advance_clock(self, ms: int) -> dict[str, int]:
        """Advance the injected logical clock by `ms` and return {"nowMs": now}."""
        # TODO: validate ms (integer, not negative), then move the clock under
        #       the lock. This clock is the only time source in the service.
        raise NotImplementedError("advance_clock is not implemented yet")

    # ---------------------------------------------------------------- policies
    def configure(self, key: Any, capacity: Any, refill_per_second: Any) -> dict[str, bool]:
        """Register the policy for `key`. Raise on invalid input."""
        # TODO: validate key / capacity / refillPerSecond first, then store the
        #       policy and reset that key's bucket to full.
        raise NotImplementedError("configure is not implemented yet")

    # ----------------------------------------------------------------- acquire
    def acquire(self, key: Any, tokens: Any = 1) -> dict[str, Any]:
        """Return {"allowed": bool, "remaining": int, "retryAfterMs"?: int}."""
        # TODO: refill from elapsed logical time (capped at capacity), decide,
        #       write the balance back, update the audit counters - all in one
        #       atomic step. `retryAfterMs` must round up and must be absent
        #       when the policy can never refill.
        raise NotImplementedError("acquire is not implemented yet")

    # ------------------------------------------------------------ introspection
    def state(self, key: Any = None) -> dict[str, Any]:
        """Return the documented snapshot for one key, or for the whole service."""
        # TODO: per-key snapshot {key, configured, tracked, capacity,
        #       refillPerSecond, remaining, nowMs}. Must not create state.
        raise NotImplementedError("state is not implemented yet")

    def audit(self) -> dict[str, int]:
        """Return {"requests", "allowed", "rejected", "grantedTokens"}."""
        raise NotImplementedError("audit is not implemented yet")
