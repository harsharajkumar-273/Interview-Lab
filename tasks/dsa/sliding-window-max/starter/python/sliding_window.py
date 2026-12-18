"""Sliding window maximum - YOUR IMPLEMENTATION GOES HERE.

Read spec.md for the full contract. `adapter.py` talks to this class; you may
restructure it (add files, split modules) as long as `dispatch` keeps working.

Questions worth answering before you write code (also worth saying out loud):
  1. Which candidates can still become the maximum of some later window, and
     which can be discarded the moment a bigger value arrives?
  2. What is the loop order - discard, append, evict - and which of those
     comparisons is strict?
  3. What do size 1, size n and size n + 1 return? Decide before coding, because
     only one of them is the case that is easy to get wrong.
  4. Which queries advance `operations`, and which must not?
"""
from typing import Any


class SlidingWindow:
    """Loadable numeric series with window-maximum queries."""

    def __init__(self) -> None:
        self._values: list[float] = []
        self._operations = 0

    def init(self, values: Any) -> dict[str, int]:
        """Replace the series and reset the operation counter.

        Returns {"length": number of values}. Raise for a non-array, a
        non-numeric element or a non-finite element; the message must contain
        "values".
        """
        # TODO: validate, store, reset the counter.
        raise NotImplementedError("init is not implemented yet")

    def max_window(self, size: Any) -> dict[str, list[float]]:
        """Maximum of every window of `size`, left to right.

        Returns {"maxima": [...]} with n - size + 1 entries, or an empty list
        when size > n. Must be O(n) in the series length.
        """
        # TODO: validate size ("size"), count the call, then one linear pass with
        #       a monotonic structure of candidate indices.
        raise NotImplementedError("max_window is not implemented yet")

    def max_at(self, index: Any, size: Any) -> dict[str, Any]:
        """Maximum of the single window starting at `index`.

        Returns {"value": number} or {"value": None} when the window is not
        entirely inside the series.
        """
        # TODO: validate index ("index") and size ("size"); out of range is a
        #       normal answer, not an error.
        raise NotImplementedError("max_at is not implemented yet")

    def state(self) -> dict[str, int]:
        """Return {"operations": accepted window queries since the last init}."""
        raise NotImplementedError("state is not implemented yet")
