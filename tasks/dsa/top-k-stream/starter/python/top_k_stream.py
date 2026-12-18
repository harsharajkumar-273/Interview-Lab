"""Top-K frequent items - YOUR IMPLEMENTATION GOES HERE.

Read spec.md for the full contract. `adapter.py` talks to this class; you may
restructure it (add files, split modules) as long as `dispatch` keeps working.

Questions worth answering before you write code (also worth saying out loud):
  1. Which structure owns the counts, and which decision owns the order?
  2. What is the total order you are returning - write the comparator down,
     tie-break included - and why must it not depend on insertion order?
  3. Where does validation go, relative to the counters you mutate?
"""


class TopKStream:
    """Exact item frequencies with a deterministic top-k query."""

    def __init__(self) -> None:
        self._counts: dict[str, int] = {}
        self._total = 0

    def push(self, item, count=None):
        """Add `count` occurrences of `item` (1 when omitted).

        Returns {"count": this item's new total, "distinct": items seen}.
        """
        # TODO: reject a bad item ("item") and a bad increment ("count") before
        #       touching any counter, then accumulate.
        raise NotImplementedError("push is not implemented yet")

    def top(self, k):
        """Return {"items": [{item, count}, ...]} with at most k entries.

        Order: count descending, then item ascending (plain string comparison).
        """
        # TODO: k is a query parameter - 0 is legal, larger than distinct is
        #       legal, negative is not.
        raise NotImplementedError("top is not implemented yet")

    def state(self):
        """Return {"distinct": items seen, "total": occurrences pushed}."""
        raise NotImplementedError("state is not implemented yet")
