/** Harness entry point: translate ops to the cache, nothing else. */
public final class Adapter {

    private static LruCache cache = new LruCache();

    public static Object dispatch(String op, Json.J args) {
        switch (op) {
            case "_reset":
                cache = new LruCache();
                return Json.obj("ok", Boolean.TRUE);

            case "configure": {
                // Type-shape conversion only: the cache owns range/integrality rules.
                Object raw = args.raw("capacity");
                if (!(raw instanceof Number number)) {
                    throw new IllegalArgumentException("capacity must be a non-negative integer");
                }
                return cache.configure(number.doubleValue());
            }

            case "put":
                return cache.put(args.str("key", ""), args.raw("value"));

            case "get":
                return cache.get(args.str("key", ""));

            case "delete":
                return cache.delete(args.str("key", ""));

            case "_state":
                return cache.state();

            default:
                throw new IllegalArgumentException("unknown op: " + op);
        }
    }
}
