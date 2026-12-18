"""Reference solution - thread-safe multi-key token bucket rate limiter (Python).

Design notes worth saying out loud in the interview:

  * The bucket balance is *continuous*. Refill is computed lazily from the
    logical clock and capped at capacity, so a fraction of a token is never
    lost and a long idle period never overfills the bucket.
  * The clock is injected (`advance_clock`). There is no `time` import in this
    file: the only source of elapsed time is `self._now_ms`, which makes the
    whole component deterministic and testable.
  * `acquire` is one indivisible read-decide-write. The lock covers the refill,
    the decision, the balance write and the audit counters together - that is
    the entire point of the exercise. A production limiter would shard the lock
    per key (or use per-key mutexes) and keep the same critical section; the
    follow-up questions go there.
  * Eviction is lossless by construction: a bucket is only dropped when it
    would already be full, so re-creating it at capacity is indistinguishable
    from having refilled it.
"""
from __future__ import annotations

import math
import threading
from typing import Any

DEFAULT_CAPACITY = 10
DEFAULT_REFILL_PER_SECOND = 1.0
IDLE_TTL_MS = 60_000

# Float slack for "is the balance at least N tokens" / "is the bucket full"
# comparisons. Buckets accumulate fractional tokens, so exact equality is the
# wrong test; the slack is far smaller than one millisecond of refill.
EPS = 1e-9


class _Bucket:
    """Mutable per-key state: a continuous balance plus two logical times."""

    __slots__ = ("tokens", "last_refill_ms", "last_touched_ms")

    def __init__(self, tokens: float, now_ms: int) -> None:
        self.tokens = tokens
        self.last_refill_ms = now_ms
        self.last_touched_ms = now_ms


class RateLimiter:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._now_ms = 0
        self._policies: dict[str, tuple[int, float]] = {}
        self._buckets: dict[str, _Bucket] = {}
        self._requests = 0
        self._allowed = 0
        self._rejected = 0
        self._granted_tokens = 0

    # ------------------------------------------------------------------- clock
    def advance_clock(self, ms: int) -> dict[str, int]:
        if isinstance(ms, bool) or not isinstance(ms, int):
            raise ValueError("advance_clock.ms must be an integer number of milliseconds")
        if ms < 0:
            raise ValueError("advance_clock.ms must not be negative")
        with self._lock:
            self._now_ms += ms
            return {"nowMs": self._now_ms}

    # ---------------------------------------------------------------- policies
    def configure(self, key: Any, capacity: Any, refill_per_second: Any) -> dict[str, bool]:
        # Validate everything before taking the lock, so a rejected call cannot
        # leave a half-written policy behind.
        if not isinstance(key, str) or not key.strip():
            raise ValueError("configure.key must be a non-empty string")
        if (
            isinstance(capacity, bool)
            or not isinstance(capacity, (int, float))
            or not math.isfinite(float(capacity))
            or float(capacity) != int(capacity)
            or int(capacity) < 1
        ):
            raise ValueError("configure.capacity must be an integer >= 1")
        if isinstance(refill_per_second, bool) or not isinstance(refill_per_second, (int, float)):
            raise ValueError("configure.refillPerSecond must be a finite number >= 0")
        rate = float(refill_per_second)
        if not math.isfinite(rate) or rate < 0:
            raise ValueError("configure.refillPerSecond must be a finite number >= 0")

        with self._lock:
            self._policies[key] = (int(capacity), rate)
            # Re-configuring starts the bucket over, full, at the current time.
            self._buckets.pop(key, None)
        return {"ok": True}

    # ----------------------------------------------------------------- acquire
    def acquire(self, key: Any, tokens: Any = 1) -> dict[str, Any]:
        if not isinstance(key, str) or not key.strip():
            raise ValueError("acquire.key must be a non-empty string")
        if isinstance(tokens, bool) or not isinstance(tokens, (int, float)):
            raise ValueError("acquire.tokens must be a positive integer")
        if float(tokens) != int(tokens):
            raise ValueError("acquire.tokens must be a positive integer")
        wanted = int(tokens)

        with self._lock:
            capacity, rate = self._policy_for(key)
            if wanted < 1 or wanted > capacity:
                raise ValueError(f"acquire.tokens must be between 1 and the bucket capacity ({capacity})")

            self._sweep()
            bucket = self._buckets.get(key)
            if bucket is None:
                bucket = _Bucket(float(capacity), self._now_ms)
                self._buckets[key] = bucket

            self._refill(bucket, capacity, rate)
            bucket.last_touched_ms = self._now_ms

            self._requests += 1
            if bucket.tokens + EPS >= wanted:
                bucket.tokens = max(0.0, bucket.tokens - wanted)
                self._allowed += 1
                self._granted_tokens += wanted
                return {"allowed": True, "remaining": self._whole(bucket.tokens)}

            self._rejected += 1
            result: dict[str, Any] = {"allowed": False, "remaining": self._whole(bucket.tokens)}
            if rate > 0:
                # Round up: a hint that is a fraction of a millisecond early just
                # gets the client refused again.
                needed = wanted - bucket.tokens
                result["retryAfterMs"] = max(0, int(math.ceil(needed * 1000.0 / rate - EPS)))
            return result

    # ------------------------------------------------------------ introspection
    def state(self, key: Any = None) -> dict[str, Any]:
        with self._lock:
            self._sweep()
            if key is not None:
                capacity, rate = self._policy_for(key)
                bucket = self._buckets.get(key)
                tracked = bucket is not None
                remaining = capacity if bucket is None else self._whole(self._project(bucket, capacity, rate))
                return {
                    "key": key,
                    "configured": key in self._policies,
                    "tracked": tracked,
                    "capacity": capacity,
                    "refillPerSecond": rate,
                    "remaining": remaining,
                    "nowMs": self._now_ms,
                }

            keys = sorted(self._policies)
            tracked_keys = sorted(self._buckets)
            remaining: dict[str, int] = {}
            for tracked_key in tracked_keys:
                cap, rate = self._policy_for(tracked_key)
                remaining[tracked_key] = self._whole(self._project(self._buckets[tracked_key], cap, rate))
            return {"keys": keys, "configured": len(keys), "tracked": tracked_keys, "remaining": remaining}

    def audit(self) -> dict[str, int]:
        with self._lock:
            return {
                "requests": self._requests,
                "allowed": self._allowed,
                "rejected": self._rejected,
                "grantedTokens": self._granted_tokens,
            }

    # ------------------------------------------------------------------ helpers
    def _policy_for(self, key: str) -> tuple[int, float]:
        return self._policies.get(key, (DEFAULT_CAPACITY, DEFAULT_REFILL_PER_SECOND))

    def _refill(self, bucket: _Bucket, capacity: int, rate: float) -> None:
        elapsed = self._now_ms - bucket.last_refill_ms
        if elapsed <= 0:
            return
        bucket.tokens = min(float(capacity), bucket.tokens + elapsed * rate / 1000.0)
        bucket.last_refill_ms = self._now_ms

    def _project(self, bucket: _Bucket, capacity: int, rate: float) -> float:
        """Balance this bucket would have at `now`, without mutating it."""
        elapsed = self._now_ms - bucket.last_refill_ms
        if elapsed <= 0:
            return bucket.tokens
        return min(float(capacity), bucket.tokens + elapsed * rate / 1000.0)

    def _sweep(self) -> None:
        """Drop buckets that are idle past the TTL *and* would be full anyway."""
        if not self._buckets:
            return
        now = self._now_ms
        for key in list(self._buckets):
            bucket = self._buckets[key]
            if now - bucket.last_touched_ms < IDLE_TTL_MS:
                continue
            capacity, rate = self._policy_for(key)
            if self._project(bucket, capacity, rate) + EPS >= capacity:
                del self._buckets[key]

    @staticmethod
    def _whole(tokens: float) -> int:
        return int(math.floor(tokens + EPS))
