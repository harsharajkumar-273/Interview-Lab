/** Harness entry point: translate ops to the stream, nothing else. */
public final class Adapter {

    private static TopKStream stream = new TopKStream();

    public static Object dispatch(String op, Json.J args) {
        switch (op) {
            case "_reset":
                stream = new TopKStream();
                return Json.obj("ok", Boolean.TRUE);

            case "push":
                return stream.push(args.str("item", ""), args.raw("count"));

            case "top":
                return stream.top(args.raw("k"));

            case "_state":
                return stream.state();

            default:
                throw new IllegalArgumentException("unknown op: " + op);
        }
    }
}
