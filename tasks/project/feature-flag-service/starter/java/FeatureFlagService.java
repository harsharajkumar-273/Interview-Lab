import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Feature flag service - YOUR IMPLEMENTATION GOES HERE.
 *
 * <p>Read spec.md for the full contract. {@code Adapter} talks to this class; you
 * may restructure it (add classes/files) as long as {@code dispatch} keeps working.
 *
 * <p>Booleans to settle before coding (also worth saying out loud):
 * <ol>
 *   <li>What makes a bucket deterministic, and what must it NOT depend on?</li>
 *   <li>Rule precedence vs the rollout threshold, and behaviour on missing attributes.</li>
 *   <li>Which counters must stay exact under concurrent assignment?</li>
 * </ol>
 */
public final class FeatureFlagService {

    public static final int BUCKETS = 100;

    private long assignments = 0;

    /**
     * Validate and register a flag.
     *
     * @param rawRules unconverted JSON rules (each a Map with attribute/operator/values/result);
     *                 parse them however you prefer, or pass already-typed rules instead.
     */
    public synchronized void createFlag(String key, int rolloutPercent, List<Object> rawRules) {
        // TODO: validate key / rolloutPercent, convert rules, reject duplicate keys.
        throw new UnsupportedOperationException("createFlag is not implemented yet");
    }

    public synchronized void updateRollout(String key, int rolloutPercent) {
        // TODO: validate, update under the monitor, raise on unknown key.
        throw new UnsupportedOperationException("updateRollout is not implemented yet");
    }

    public Map<String, Object> assign(String userId, String flagKey, Map<String, String> attributes) {
        // TODO: return a LinkedHashMap with on/bucket/reason, where reason is
        //       "rule" | "rollout" | "unknown_flag".
        throw new UnsupportedOperationException("assign is not implemented yet");
    }

    /** Pure, deterministic mapping from (flagKey, userId) to [0, 100). */
    public static int bucketFor(String flagKey, String userId) {
        // Hint: java.security.MessageDigest is available. Any well-distributed
        // hash is accepted - the suite asserts properties, not bucket values.
        throw new UnsupportedOperationException("bucketFor is not implemented yet");
    }

    public synchronized Map<String, Object> audit() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("assignments", assignments);
        out.put("distinctUsers", 0L);
        return out;
    }
}
