"""Harness entry point. Keep this thin: it only translates ops to the cache."""
from lru_cache import LruCache

_cache = LruCache()


def dispatch(op, args):
    global _cache

    if op == "_reset":
        _cache = LruCache()
        return {"ok": True}

    if op == "configure":
        return _cache.configure(args.get("capacity"))

    if op == "put":
        return _cache.put(args.get("key"), args.get("value"))

    if op == "get":
        return _cache.get(args.get("key"))

    if op == "delete":
        return _cache.delete(args.get("key"))

    if op == "_state":
        return _cache.state()

    raise ValueError(f"unknown op: {op}")
