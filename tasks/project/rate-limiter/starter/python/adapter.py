"""Harness entry point. Keep this thin: it only translates ops to the limiter."""
from rate_limiter import RateLimiter

_limiter = RateLimiter()


def dispatch(op, args):
    global _limiter

    if op == "_reset":
        _limiter = RateLimiter()
        return {"ok": True}

    if op == "configure":
        return _limiter.configure(args["key"], args["capacity"], args["refillPerSecond"])

    if op == "acquire":
        return _limiter.acquire(args["key"], args.get("tokens", 1))

    if op == "advance_clock":
        return _limiter.advance_clock(args["ms"])

    if op == "_state":
        return _limiter.state(args.get("key"))

    if op == "_audit":
        return _limiter.audit()

    raise ValueError(f"unknown op: {op}")
