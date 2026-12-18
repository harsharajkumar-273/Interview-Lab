/** Harness entry point: translate ops to the limiter, nothing else. */
public final class Adapter {

    private static RateLimiter limiter = new RateLimiter();

    public static Object dispatch(String op, Json.J args) {
        switch (op) {
            case "_reset":
                limiter = new RateLimiter();
                return Json.obj("ok", Boolean.TRUE);

            case "configure":
                return limiter.configure(args.raw("key"), args.raw("capacity"), args.raw("refillPerSecond"));

            case "acquire":
                return limiter.acquire(args.raw("key"), args.has("tokens") ? args.raw("tokens") : 1L);

            case "advance_clock":
                return limiter.advanceClock(args.raw("ms"));

            case "_state":
                return limiter.state(args.has("key") ? args.str("key") : null);

            case "_audit":
                return limiter.audit();

            default:
                throw new IllegalArgumentException("unknown op: " + op);
        }
    }
}
