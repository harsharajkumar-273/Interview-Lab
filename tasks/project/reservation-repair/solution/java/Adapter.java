/** Harness entry point: translate ops to the service, nothing else. */
public final class Adapter {

    private static ReservationService service = new ReservationService();

    public static Object dispatch(String op, Json.J args) {
        switch (op) {
            case "_reset":
                service = new ReservationService();
                return Json.obj("ok", Boolean.TRUE);

            case "load_state":
                return service.loadState(args.raw("reservations"), args.raw("inventory"));

            case "audit_state":
                return service.audit();

            case "repair":
                return service.repair(Boolean.TRUE.equals(args.raw("dryRun")));

            case "reserve":
                return service.reserve(args.raw("sku"), args.raw("qty"), args.raw("reservationId"));

            case "advance_clock":
                return service.advanceClock(args.raw("ticks"));

            case "_state":
                return service.snapshot();

            default:
                throw new IllegalArgumentException("unknown op: " + op);
        }
    }
}
