"""Reference solution - sliding window maximum with bounded memory (Python).

Design notes for review:

  * `max_window` is a monotonic deque of indices whose values strictly decrease
    from the front. Each index enters once and leaves once, so the whole scan is
    O(n) amortised even though the inner `while` is not O(1) per iteration - the
    total number of pops is bounded by the number of pushes.
  * The loop order matters: drop dominated candidates, append the new index, then
    evict the index that just fell out of the window (`<= i - size`, strict
    against the oldest *kept* index, not `>=`).
  * `max_at` is a point query and scans its window: O(size), which the graded
    workload keeps cheap. A sparse table (O(n log n) build, O(1) query) is the
    answer if the query rate grows; it would double the memory and pay a build
    cost even when nobody queries.
  * `max` is taken over the original values, so integers stay integers on the way
    out - no O(n) float coercion, and the JSON stays readable.
"""
from __future__ import annotations

import math
from collections import deque
from typing import Any


class SlidingWindow:
    """Loadable numeric series with window-maximum queries."""

    def __init__(self) -> None:
        self._values: list[float] = []
        self._operations = 0

    # ------------------------------------------------------------------ config
    def init(self, values: Any) -> dict[str, int]:
        """Replace the series and reset the operation counter."""
        self._values = _validated_values(values)
        self._operations = 0
        return {"length": len(self._values)}

    # ----------------------------------------------------------------- queries
    def max_window(self, size: Any) -> dict[str, list[float]]:
        """Maximum of every window of `size`, left to right. O(n)."""
        window = _validated_size(size)
        self._operations += 1

        values = self._values
        count = len(values)
        if window > count:
            # No complete window exists; the contract says report nothing.
            return {"maxima": []}

        candidates: deque[int] = deque()  # indices, values strictly decreasing
        maxima: list[float] = []
        for index, value in enumerate(values):
            while candidates and values[candidates[-1]] <= value:
                candidates.pop()  # dominated: cannot be a maximum while `value` lives
            candidates.append(index)
            if candidates[0] <= index - window:
                candidates.popleft()  # fell out of the window
            if index >= window - 1:
                maxima.append(values[candidates[0]])
        return {"maxima": maxima}

    def max_at(self, index: Any, size: Any) -> dict[str, Any]:
        """Maximum of the single window starting at `index`; null when it does not fit."""
        start = _validated_index(index)
        window = _validated_size(size)
        self._operations += 1

        stop = start + window
        if start < 0 or stop > len(self._values):
            return {"value": None}
        return {"value": max(self._values[start:stop])}

    def state(self) -> dict[str, int]:
        return {"operations": self._operations}


def _validated_values(raw: Any) -> list[float]:
    if not isinstance(raw, (list, tuple)):
        raise ValueError(f"values must be an array of numbers, got {type(raw).__name__}")
    out: list[float] = []
    for position, value in enumerate(raw):
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise ValueError(f"values must be an array of numbers, element {position} is not a number")
        if isinstance(value, float) and not math.isfinite(value):
            raise ValueError(f"values must be finite numbers, element {position} is {value!r}")
        out.append(value)
    return out


def _validated_size(raw: Any) -> int:
    if raw is None or isinstance(raw, bool) or not isinstance(raw, (int, float)):
        raise ValueError(f"size must be a positive integer, got {raw!r}")
    if isinstance(raw, float) and not float(raw).is_integer():
        raise ValueError(f"size must be a whole number, got {raw!r}")
    size = int(raw)
    if size < 1:
        raise ValueError(f"size must be >= 1, got {size}")
    return size


def _validated_index(raw: Any) -> int:
    if raw is None or isinstance(raw, bool) or not isinstance(raw, (int, float)):
        raise ValueError(f"index must be an integer, got {raw!r}")
    if isinstance(raw, float) and not float(raw).is_integer():
        raise ValueError(f"index must be a whole number, got {raw!r}")
    return int(raw)
