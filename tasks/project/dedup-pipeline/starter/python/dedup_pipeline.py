"""Collision-safe deduplication pipeline - YOUR IMPLEMENTATION GOES HERE.

Read spec.md for the full contract. The adapter talks to this class; you are free to
restructure it (add files, split modules) as long as `dispatch` in adapter.py keeps
working.

Design questions worth answering in a comment - and out loud to the interviewer -
before you write code:

  1. What is a hash here: an identity or an index? What has to be true before two
     items are treated as the same blob?
  2. What must a REJECTED item leave untouched? List the invariants before coding.
  3. `stored` is about the id-to-blob mapping, `uniqueBlobs` is about bytes. Keep the
     two ideas in different counters.
  4. Which steps in ingest() are read-modify-write, and therefore need the lock?
"""
from __future__ import annotations

import threading
from typing import Any, Iterable

MAX_ID_LEN = 64
MAX_CONTENT_BYTES = 256
STRATEGIES = ("strong", "weak")


class DedupPipeline:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._strategy = "strong"
        # Hints (reshape freely): blobs are the distinct contents, buckets index them
        # by hash, ids map a client id onto a blob.
        self._blobs: list[Any] = []
        self._buckets: dict[str, list[Any]] = {}
        self._ids: dict[str, Any] = {}
        self._unique_bytes = 0
        self._total_ingested = 0
        self._collisions = 0
        self._rejections = 0

    # ------------------------------------------------------------------ hashing
    def set_hash(self, strategy: str) -> dict[str, Any]:
        """Select the active hash strategy ("strong" | "weak"); refuse on a non-empty store."""
        # TODO: validate the strategy, refuse when blobs are stored, then switch.
        raise NotImplementedError("set_hash is not implemented yet")

    # ------------------------------------------------------------------- writes
    def ingest(self, item_id: Any, content: Any) -> dict[str, Any]:
        """Store one item. Returns {"stored", "hash", "canonicalId"}, raises on bad input."""
        # TODO: validate id then content; reject a conflicting id; hash into a bucket;
        #       byte-compare the candidates; create the blob or reuse it.
        raise NotImplementedError("ingest is not implemented yet")

    def ingest_batch(self, items: Iterable[Any]) -> dict[str, Any]:
        """Per-item isolation: reject bad items and report their indexes."""
        # TODO: {"accepted": int, "rejected": int, "rejectedIndexes": [int]}
        raise NotImplementedError("ingest_batch is not implemented yet")

    # -------------------------------------------------------------------- reads
    def lookup(self, item_id: Any) -> dict[str, Any]:
        """{"content", "canonicalId"} for a known id, both None otherwise."""
        raise NotImplementedError("lookup is not implemented yet")

    def stats(self) -> dict[str, Any]:
        """{"uniqueBlobs", "uniqueBytes", "totalIngested", "dedupRatio"}."""
        raise NotImplementedError("stats is not implemented yet")

    def audit(self) -> dict[str, int]:
        """{"uniqueBlobs", "ids", "collisions", "rejections"}."""
        raise NotImplementedError("audit is not implemented yet")
