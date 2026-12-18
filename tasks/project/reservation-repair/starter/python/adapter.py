"""Harness entry point. Keep this thin: it only translates ops to the service."""
from reservation_service import ReservationService

_service = ReservationService()


def dispatch(op, args):
    global _service

    if op == "_reset":
        _service = ReservationService()
        return {"ok": True}

    if op == "load_state":
        return _service.load_state(args.get("reservations"), args.get("inventory"))

    if op == "audit_state":
        return _service.audit()

    if op == "repair":
        return _service.repair(bool(args.get("dryRun", False)))

    if op == "reserve":
        return _service.reserve(args.get("sku"), args.get("qty"), args.get("reservationId"))

    if op == "advance_clock":
        return _service.advance_clock(args.get("ticks"))

    if op == "_state":
        return _service.state()

    raise ValueError(f"unknown op: {op}")
