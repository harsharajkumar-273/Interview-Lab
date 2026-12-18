"""Reference solution - top-K frequent items in a stream (Python).

Design notes an interviewer would want to hear:

  * Two concerns, kept apart: a plain dict owns the *counts*, and `top` imposes
    the *order*. Keeping a structure sorted on every push would pay O(d) per
    event to answer a query nobody has asked yet.
  * The ordering is a total order: (count, item) with count descending and item
    ascending. Because the tie-break is a property of the data and not of the
    container, the same counters always produce the same list - which is what
    makes this safe across replicas and replays. Insertion order is never
    consulted, and `dict` iteration order is never relied on.
  * `top` sorts O(d log d) and slices. A bounded min-heap of size k would be
    O(d log k); it is the right answer once k << d shows up in a profile, and
    the wrong answer to write first, because the inverted comparator (worst
    element on top, tie-break reversed) is easy to get subtly wrong.
  * Validation happens before any mutation, so a rejected push is a no-op.
"""
from __future__ import annotations

from typing import Any


class TopKStream:
    """Exact item frequencies with a deterministic top-k query."""

    def __init__(self) -> None:
        self._counts: dict[str, int] = {}
        self._total = 0

    # ------------------------------------------------------------------ writes
    def push(self, item: Any, count: Any = 1) -> dict[str, int]:
        """Add `count` occurrences of `item`. Returns {count, distinct}."""
        # Validate both arguments first: a rejected push must change nothing.
        _require_item(item)
        increment = _validated_count(count)

        self._counts[item] = self._counts.get(item, 0) + increment
        self._total += increment
        return {"count": self._counts[item], "distinct": len(self._counts)}

    # ------------------------------------------------------------------ queries
    def top(self, k: Any) -> dict[str, list[dict[str, Any]]]:
        """Return at most k entries, count descending then item ascending."""
        limit = _validated_k(k)
        ordered = sorted(self._counts.items(), key=lambda pair: (-pair[1], pair[0]))
        return {"items": [{"item": item, "count": count} for item, count in ordered[:limit]]}

    def state(self) -> dict[str, int]:
        return {"distinct": len(self._counts), "total": self._total}


def _require_item(item: Any) -> None:
    if not isinstance(item, str) or not item:
        raise ValueError(f"item must be a non-empty string, got {item!r}")


def _validated_count(value: Any) -> int:
    """`count` is an increment: an integer >= 1 (1 when omitted)."""
    if value is None:
        return 1
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"count must be an integer >= 1, got {value!r}")
    if isinstance(value, float) and not value.is_integer():
        raise ValueError(f"count must be a whole number, got {value!r}")
    increment = int(value)
    if increment < 1:
        raise ValueError(f"count must be >= 1, got {increment}")
    return increment


def _validated_k(value: Any) -> int:
    if value is None or isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"k must be a non-negative integer, got {value!r}")
    if isinstance(value, float) and not value.is_integer():
        raise ValueError(f"k must be a whole number, got {value!r}")
    limit = int(value)
    if limit < 0:
        raise ValueError(f"k must be >= 0, got {limit}")
    return limit
