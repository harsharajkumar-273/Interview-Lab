"""Harness entry point. Keep this thin: it only translates ops to the series."""
from sliding_window import SlidingWindow

_series = SlidingWindow()


def dispatch(op, args):
    global _series

    if op == "_reset":
        _series = SlidingWindow()
        return {"ok": True}

    if op == "init":
        return _series.init(args.get("values"))

    if op == "max_window":
        return _series.max_window(args.get("size"))

    if op == "max_at":
        return _series.max_at(args.get("index"), args.get("size"))

    if op == "_state":
        return _series.state()

    raise ValueError(f"unknown op: {op}")
