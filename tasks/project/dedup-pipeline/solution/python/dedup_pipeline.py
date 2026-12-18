"""Reference solution - collision-safe file deduplication pipeline (Python).

Design notes an interviewer would want to hear:

  * the hash is a *bucket index*: blobs live in `hash -> [blob]` buckets and every
    candidate is compared byte-for-byte before it is merged. The weak strategy
    exists precisely to prove that this comparison is on the hot path;
  * `canonicalId` is a sequence number, not a digest. Deriving it from the hash
    would reintroduce the very bug the byte comparison prevents;
  * an id is bound to a blob forever, so the conflict check happens *before* any
    mutation: a rejected item leaves no residue;
  * `totalIngested` counts accepted items, `uniqueBlobs` counts distinct bytes -
    keeping those two counters independent is what makes dedupRatio meaningful;
  * one lock covers the whole ingest path (bucket insert, id insert, counters),
    because every one of those steps is a read-modify-write.
"""
from __future__ import annotations

import hashlib
import threading
from typing import Any, Iterable

MAX_ID_LEN = 64
MAX_CONTENT_BYTES = 256
ID_ALPHABET = frozenset(
    "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-"
)
STRATEGIES = ("strong", "weak")


class _Blob:
    """One distinct content, stored once and shared by every id that names it."""

    __slots__ = ("content", "digest", "canonical_id")

    def __init__(self, content: str, digest: str, canonical_id: str) -> None:
        self.content = content
        self.digest = digest
        self.canonical_id = canonical_id


class DedupPipeline:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._strategy = "strong"
        self._blobs: list[_Blob] = []
        self._buckets: dict[str, list[_Blob]] = {}
        self._ids: dict[str, _Blob] = {}
        self._unique_bytes = 0
        self._total_ingested = 0
        self._collisions = 0
        self._rejections = 0

    # ------------------------------------------------------------------ hashing
    def set_hash(self, strategy: str) -> dict[str, Any]:
        """Select the active hash strategy. Refuses to rehash a non-empty store."""
        if not isinstance(strategy, str) or strategy not in STRATEGIES:
            raise ValueError(f"strategy must be one of {STRATEGIES}, got {strategy!r}")
        with self._lock:
            if self._blobs:
                raise ValueError("cannot change hash strategy while blobs are stored; reset state first")
            self._strategy = strategy
            return {"strategy": strategy}

    def _hash(self, raw: bytes) -> str:
        if self._strategy == "weak":
            # Deliberately terrible: every content of the same byte length collides.
            return str(len(raw))
        return hashlib.sha256(raw).hexdigest()

    # ------------------------------------------------------------------- writes
    def ingest(self, item_id: Any, content: Any) -> dict[str, Any]:
        """Store one item. Raises on invalid input, changing no state."""
        with self._lock:
            return self._ingest_locked(item_id, content)

    def ingest_batch(self, items: Iterable[Any]) -> dict[str, Any]:
        """Per-item isolation: one bad item never aborts or rolls back the batch."""
        if not isinstance(items, (list, tuple)):
            raise ValueError("items must be an array of {id, content} objects")
        accepted = 0
        rejected_indexes: list[int] = []
        for index, item in enumerate(items):
            if not isinstance(item, dict):
                with self._lock:
                    self._rejections += 1
                rejected_indexes.append(index)
                continue
            try:
                self.ingest(item.get("id"), item.get("content"))
                accepted += 1
            except ValueError:
                rejected_indexes.append(index)
        return {
            "accepted": accepted,
            "rejected": len(rejected_indexes),
            "rejectedIndexes": rejected_indexes,
        }

    def _ingest_locked(self, item_id: Any, content: Any) -> dict[str, Any]:
        try:
            self._validate_id(item_id)
            raw = self._validate_content(content)
        except ValueError:
            self._rejections += 1
            raise
        known = self._ids.get(item_id)
        if known is not None and known.content != content:
            self._rejections += 1
            raise ValueError(f"id {item_id!r} is already bound to different content")

        digest = self._hash(raw)
        bucket = self._buckets.get(digest)
        blob = None
        if bucket is not None:
            for candidate in bucket:
                if candidate.content == content:
                    blob = candidate
                    break

        if blob is None:
            if bucket:
                # The hash matched an existing bucket but no byte comparison did:
                # this is the collision the audit counter exists for.
                self._collisions += 1
            blob = _Blob(content, digest, f"blob-{len(self._blobs) + 1}")
            self._blobs.append(blob)
            self._buckets.setdefault(digest, []).append(blob)
            self._unique_bytes += len(raw)

        stored = known is None
        if stored:
            self._ids[item_id] = blob
        self._total_ingested += 1
        return {"stored": stored, "hash": digest, "canonicalId": blob.canonical_id}

    # -------------------------------------------------------------------- reads
    def lookup(self, item_id: Any) -> dict[str, Any]:
        with self._lock:
            blob = self._ids.get(item_id) if isinstance(item_id, str) else None
            if blob is None:
                return {"content": None, "canonicalId": None}
            return {"content": blob.content, "canonicalId": blob.canonical_id}

    def stats(self) -> dict[str, Any]:
        with self._lock:
            return {
                "uniqueBlobs": len(self._blobs),
                "uniqueBytes": self._unique_bytes,
                "totalIngested": self._total_ingested,
                "dedupRatio": self._ratio(),
            }

    def audit(self) -> dict[str, int]:
        with self._lock:
            return {
                "uniqueBlobs": len(self._blobs),
                "ids": len(self._ids),
                "collisions": self._collisions,
                "rejections": self._rejections,
            }

    def _ratio(self) -> float:
        if self._total_ingested == 0:
            return 0
        return (self._total_ingested - len(self._blobs)) / self._total_ingested

    # ------------------------------------------------------------------ helpers
    @staticmethod
    def _validate_id(item_id: Any) -> None:
        if not isinstance(item_id, str) or not item_id:
            raise ValueError(f"id must be a non-empty string of at most {MAX_ID_LEN} chars")
        if len(item_id) > MAX_ID_LEN or any(char not in ID_ALPHABET for char in item_id):
            raise ValueError(f"id {item_id!r} must be at most {MAX_ID_LEN} chars of [A-Za-z0-9_-]")

    @staticmethod
    def _validate_content(content: Any) -> bytes:
        if not isinstance(content, str):
            raise ValueError("content must be a string")
        raw = content.encode("utf-8")
        if len(raw) > MAX_CONTENT_BYTES:
            raise ValueError(f"content must be at most {MAX_CONTENT_BYTES} UTF-8 bytes, got {len(raw)}")
        return raw
