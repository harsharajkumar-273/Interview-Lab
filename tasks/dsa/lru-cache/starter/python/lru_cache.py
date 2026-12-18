"""LRU cache - YOUR IMPLEMENTATION GOES HERE.

Read spec.md for the full contract. `adapter.py` talks to this class; you may
restructure it (add files, split modules) as long as `dispatch` keeps working.

Questions worth answering before you write code (also worth saying out loud):
  1. A dict alone gives O(1) lookup but not O(1) recency. What second structure
     makes "promote this key" and "drop the oldest key" constant time, and what
     invariant keeps the two agreeing?
  2. Which of your operations are allowed to change recency order?
  3. What is capacity 0, and what should put() report there?
"""


class LruCache:
    """Bounded map that evicts the least recently used key when full."""

    def __init__(self) -> None:
        self._capacity = 0

    # ---------------------------------------------------------------- config
    def configure(self, capacity):
        """Set the capacity and clear the cache. Raise on an invalid capacity.

        Returns {"ok": True, "capacity": int}.
        """
        # TODO: validate; anything non-integral or negative raises a ValueError
        #       whose message contains "capacity".
        raise NotImplementedError("configure is not implemented yet")

    # ----------------------------------------------------------------- writes
    def put(self, key, value):
        """Insert or update one entry.

        Returns {"size": int, "evicted": key-or-None}.
        """
        # TODO: reject a bad key ("key must be"), update-in-place + promote,
        #       otherwise insert; evict the tail when full; capacity 0 stores
        #       nothing and reports the discarded key.
        raise NotImplementedError("put is not implemented yet")

    def delete(self, key):
        """Drop one entry if present. Returns {"deleted": bool, "size": int}."""
        # TODO: absent keys are a normal outcome - do not raise.
        raise NotImplementedError("delete is not implemented yet")

    # ------------------------------------------------------------------ reads
    def get(self, key):
        """Look one entry up. Returns {"found": bool, "value": any}."""
        # TODO: a hit promotes; a miss must leave recency order untouched.
        raise NotImplementedError("get is not implemented yet")

    def state(self):
        """Inspection hook. Returns {"size": int, "order": [key, ...]}.

        `order` runs from most recently used to least recently used, and is
        allowed to be O(size).
        """
        raise NotImplementedError("state is not implemented yet")
