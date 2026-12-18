"""Harness entry point. Keep this thin: it only translates ops to your service."""
from feature_flag_service import FeatureFlagService

_service = FeatureFlagService()


def dispatch(op, args):
    global _service

    if op == "_reset":
        _service = FeatureFlagService()
        return {"ok": True}

    if op == "create_flag":
        _service.create_flag(
            args["key"],
            args.get("rolloutPercent", 0),
            args.get("rules"),
        )
        return {"ok": True}

    if op == "update_rollout":
        _service.update_rollout(args["key"], args["rolloutPercent"])
        return {"ok": True}

    if op == "assign":
        return _service.assign(
            args["userId"],
            args["flagKey"],
            args.get("attributes"),
        )

    if op == "_audit":
        return _service.audit()

    raise ValueError(f"unknown op: {op}")
