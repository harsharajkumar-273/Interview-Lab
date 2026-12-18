"""Harness entry point. Keep this thin: it only translates ops to the stream."""
from top_k_stream import TopKStream

_stream = TopKStream()


def dispatch(op, args):
    global _stream

    if op == "_reset":
        _stream = TopKStream()
        return {"ok": True}

    if op == "push":
        return _stream.push(args.get("item"), args.get("count"))

    if op == "top":
        return _stream.top(args.get("k"))

    if op == "_state":
        return _stream.state()

    raise ValueError(f"unknown op: {op}")
