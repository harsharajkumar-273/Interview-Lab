/** Harness entry point: translate ops to the series, nothing else. */
public final class Adapter {

    private static SlidingWindow series = new SlidingWindow();

    public static Object dispatch(String op, Json.J args) {
        switch (op) {
            case "_reset":
                series = new SlidingWindow();
                return Json.obj("ok", Boolean.TRUE);

            case "init":
                return series.init(args.raw("values"));

            case "max_window":
                return series.maxWindow(args.raw("size"));

            case "max_at":
                return series.maxAt(args.raw("index"), args.raw("size"));

            case "_state":
                return series.state();

            default:
                throw new IllegalArgumentException("unknown op: " + op);
        }
    }
}
