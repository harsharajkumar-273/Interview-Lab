import java.util.LinkedHashMap;
import java.util.Map;

/** Harness entry point: translate ops to the service, nothing else. */
public final class Adapter {

    private static FeatureFlagService service = new FeatureFlagService();

    public static Object dispatch(String op, Json.J args) {
        switch (op) {
            case "_reset":
                service = new FeatureFlagService();
                return Json.obj("ok", Boolean.TRUE);

            case "create_flag": {
                service.createFlag(
                        args.str("key"),
                        args.asInt("rolloutPercent", 0),
                        args.has("rules") ? args.list("rules") : null);
                return Json.obj("ok", Boolean.TRUE);
            }

            case "update_rollout": {
                service.updateRollout(args.str("key"), args.asInt("rolloutPercent", 0));
                return Json.obj("ok", Boolean.TRUE);
            }

            case "assign": {
                Map<String, String> attributes = new LinkedHashMap<>();
                if (args.has("attributes")) {
                    for (Map.Entry<String, Object> entry : args.obj("attributes").map().entrySet()) {
                        if (entry.getValue() != null) attributes.put(entry.getKey(), String.valueOf(entry.getValue()));
                    }
                }
                return service.assign(args.str("userId"), args.str("flagKey"), attributes);
            }

            case "_audit":
                return service.audit();

            default:
                throw new IllegalArgumentException("unknown op: " + op);
        }
    }
}
