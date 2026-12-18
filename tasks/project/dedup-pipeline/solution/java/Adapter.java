import java.util.List;

/** Harness entry point: translate ops to the pipeline, nothing else. */
public final class Adapter {

    private static DedupPipeline pipeline = new DedupPipeline();

    @SuppressWarnings("unchecked")
    public static Object dispatch(String op, Json.J args) {
        switch (op) {
            case "_reset":
                pipeline = new DedupPipeline();
                return Json.obj("ok", Boolean.TRUE);

            case "set_hash":
                return pipeline.setHash(args.raw("strategy"));

            case "ingest":
                return pipeline.ingest(args.raw("id"), args.raw("content"));

            case "ingest_batch":
                return pipeline.ingestBatch(args.has("items") ? (List<Object>) args.raw("items") : null);

            case "lookup":
                return pipeline.lookup(args.raw("id"));

            case "stats":
                return pipeline.stats();

            case "_audit":
                return pipeline.audit();

            default:
                throw new IllegalArgumentException("unknown op: " + op);
        }
    }
}
