"""Reference solution - LRU cache with O(1) operations (Python).

Design notes worth saying out loud in review:

  * Two structures, one invariant. A dict gives O(1) key -> node lookup; a
    doubly linked list of the same nodes gives O(1) "move to front" and O(1)
    "drop the tail". The invariant that keeps them honest is
    `len(self._nodes) == number of nodes between head and tail`, and every
    mutation updates both in the same critical section.
  * Sentinel head/tail. Two dummy nodes remove every `if node.prev is None`
    branch from the pointer surgery, which is where hand-written LRU caches
    usually break. This is the standard tradeoff: two extra objects for
    branch-free unlink.
  * A miss touches nothing. `get` looks the node up, and only a hit promotes -
    the ordering of those two statements is the whole "no spurious promotion"
    requirement.
  * capacity 0 is a normal configuration, not an error. `put` cannot store
    anything, so it reports the key it discarded; `size` stays 0.
"""
from __future__ import annotations

from typing import Any


class _Node:
    """A cache entry, doubly linked into the recency list."""

    __slots__ = ("key", "value", "prev", "next")

    def __init__(self, key: Any = None, value: Any = None) -> None:
        self.key = key
        self.value = value
        self.prev: "_Node | None" = None
        self.next: "_Node | None" = None


class LruCache:
    """Bounded, recency-evicting map. Every public operation is O(1) average."""

    def __init__(self) -> None:
        self._capacity = 0
        self._nodes: dict[str, _Node] = {}
        # head.next is the most recently used node; tail.prev is the LRU node.
        self._head = _Node()
        self._tail = _Node()
        self._head.next = self._tail
        self._tail.prev = self._head

    # ---------------------------------------------------------------- config
    def configure(self, capacity: Any) -> dict[str, Any]:
        """Set the capacity and drop every entry (the documented reset path)."""
        self._capacity = _validated_capacity(capacity)
        self._nodes.clear()
        self._head.next = self._tail
        self._tail.prev = self._head
        return {"ok": True, "capacity": self._capacity}

    # ----------------------------------------------------------------- writes
    def put(self, key: Any, value: Any) -> dict[str, Any]:
        """Insert or update; promote and, when full, evict the tail."""
        _require_key(key)

        existing = self._nodes.get(key)
        if existing is not None:
            existing.value = value
            self._move_to_front(existing)
            return {"size": len(self._nodes), "evicted": None}

        if self._capacity == 0:
            # Nothing can be stored: the key we were handed is discarded at once.
            return {"size": 0, "evicted": key}

        evicted: str | None = None
        if len(self._nodes) >= self._capacity:
            lru = self._tail.prev
            assert lru is not None and lru is not self._head
            self._unlink(lru)
            del self._nodes[lru.key]
            evicted = lru.key

        node = _Node(key, value)
        self._nodes[key] = node
        self._push_front(node)
        return {"size": len(self._nodes), "evicted": evicted}

    def delete(self, key: Any) -> dict[str, Any]:
        """Remove a key if present. Absent is a normal outcome, not an error."""
        _require_key(key)
        node = self._nodes.pop(key, None)
        if node is None:
            return {"deleted": False, "size": len(self._nodes)}
        self._unlink(node)
        return {"deleted": True, "size": len(self._nodes)}

    # ------------------------------------------------------------------ reads
    def get(self, key: Any) -> dict[str, Any]:
        """Read a key, promoting it on a hit and changing nothing on a miss."""
        _require_key(key)
        node = self._nodes.get(key)
        if node is None:
            return {"found": False, "value": None}
        self._move_to_front(node)
        return {"found": True, "value": node.value}

    def state(self) -> dict[str, Any]:
        """Grading hook: O(size) walk from MRU to LRU."""
        order: list[str] = []
        node = self._head.next
        while node is not None and node is not self._tail:
            order.append(node.key)
            node = node.next
        return {"size": len(self._nodes), "order": order}

    # ---------------------------------------------------------------- helpers
    def _unlink(self, node: _Node) -> None:
        node.prev.next = node.next  # type: ignore[union-attr]
        node.next.prev = node.prev  # type: ignore[union-attr]

    def _push_front(self, node: _Node) -> None:
        node.prev = self._head
        node.next = self._head.next
        self._head.next.prev = node  # type: ignore[union-attr]
        self._head.next = node

    def _move_to_front(self, node: _Node) -> None:
        if self._head.next is node:
            return  # already MRU; skip the pointer churn
        self._unlink(node)
        self._push_front(node)


def _validated_capacity(value: Any) -> int:
    """Accept any integral, non-negative number; reject everything else."""
    if value is None or isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"capacity must be a non-negative integer, got {value!r}")
    if isinstance(value, float) and not value.is_integer():
        raise ValueError(f"capacity must be a whole number, got {value!r}")
    capacity = int(value)
    if capacity < 0:
        raise ValueError(f"capacity must be non-negative, got {capacity}")
    return capacity


def _require_key(key: Any) -> None:
    if not isinstance(key, str) or not key:
        raise ValueError(f"key must be a non-empty string, got {key!r}")
