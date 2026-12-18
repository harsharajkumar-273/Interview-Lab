import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Reference solution - deterministic feature flag service (Java).
 *
 * <p>Bucketing is a pure static function of (flagKey, userId): no state, no lock,
 * no randomness, so it runs on every request without contending. Rule evaluation
 * happens before the rollout threshold, and the mutable flag table is guarded by
 * a single monitor held only for short read/write sections.
 */
public final class FeatureFlagService {

    public static final int BUCKETS = 100;

    public static final class Rule {
        private final String attribute;
        private final String operator;
        private final List<String> values;
        private final String result;

        public Rule(String attribute, String operator, List<String> values, String result) {
            if (attribute == null || attribute.isEmpty()) throw new IllegalArgumentException("rule.attribute is required");
            if (!operator.equals("in") && !operator.equals("not_in") && !operator.equals("equals")) {
                throw new IllegalArgumentException("unsupported operator: " + operator);
            }
            if (!result.equals("on") && !result.equals("off")) {
                throw new IllegalArgumentException("rule.result must be 'on' or 'off', got " + result);
            }
            this.attribute = attribute;
            this.operator = operator;
            this.values = List.copyOf(values);
            this.result = result;
        }

        public boolean matches(Map<String, String> attributes) {
            if (attributes == null) return false;
            String actual = attributes.get(attribute);
            if (actual == null) return false;
            return switch (operator) {
                case "in" -> values.contains(actual);
                case "not_in" -> !values.contains(actual);
                default -> !values.isEmpty() && values.get(0).equals(actual);
            };
        }

        public String result() {
            return result;
        }
    }

    private static final class Flag {
        int rolloutPercent;
        final List<Rule> rules;

        Flag(int rolloutPercent, List<Rule> rules) {
            this.rolloutPercent = rolloutPercent;
            this.rules = rules;
        }
    }

    private final Map<String, Flag> flags = new HashMap<>();
    private final Set<String> users = new HashSet<>();
    private long assignments = 0;

    public synchronized void createFlag(String key, int rolloutPercent, List<Object> rawRules) {
        if (key == null || key.trim().isEmpty()) throw new IllegalArgumentException("flag key must be a non-empty string");
        validateRollout(rolloutPercent);
        List<Rule> rules = parseRules(rawRules);
        if (flags.containsKey(key)) throw new IllegalStateException("flag already exists: " + key);
        flags.put(key, new Flag(rolloutPercent, rules));
    }

    public synchronized void updateRollout(String key, int rolloutPercent) {
        validateRollout(rolloutPercent);
        Flag flag = flags.get(key);
        if (flag == null) throw new IllegalStateException("unknown flag: " + key);
        flag.rolloutPercent = rolloutPercent;
    }

    public Map<String, Object> assign(String userId, String flagKey, Map<String, String> attributes) {
        Flag flag;
        List<Rule> rules;
        int rolloutPercent;
        int bucket;
        synchronized (this) {
            assignments += 1;
            users.add(String.valueOf(userId));
            flag = flags.get(flagKey);
            if (flag == null) {
                Map<String, Object> off = new LinkedHashMap<>();
                off.put("on", Boolean.FALSE);
                off.put("bucket", -1L);
                off.put("reason", "unknown_flag");
                return off;
            }
            rules = flag.rules;
            rolloutPercent = flag.rolloutPercent;
            bucket = bucketFor(flagKey, userId);
        }

        for (Rule rule : rules) {
            if (rule.matches(attributes)) {
                return decision(rule.result().equals("on"), bucket, "rule");
            }
        }
        return decision(bucket < rolloutPercent, bucket, "rollout");
    }

    public synchronized Map<String, Object> audit() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("assignments", assignments);
        out.put("distinctUsers", (long) users.size());
        return out;
    }

    /** Pure function: the same (flagKey, userId) always yields the same bucket in [0, 100). */
    public static int bucketFor(String flagKey, String userId) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest((flagKey + "\u0000" + userId).getBytes(StandardCharsets.UTF_8));
            int value = ((hash[0] & 0xFF) << 24) | ((hash[1] & 0xFF) << 16) | ((hash[2] & 0xFF) << 8) | (hash[3] & 0xFF);
            return Math.floorMod(value, BUCKETS);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }

    private static Map<String, Object> decision(boolean on, int bucket, String reason) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("on", on);
        out.put("bucket", (long) bucket);
        out.put("reason", reason);
        return out;
    }

    private static void validateRollout(int value) {
        if (value < 0 || value > 100) {
            throw new IllegalArgumentException("rolloutPercent must be between 0 and 100, got " + value);
        }
    }

    private static List<Rule> parseRules(List<Object> raw) {
        List<Rule> rules = new ArrayList<>();
        if (raw == null) return rules;
        for (Object item : raw) {
            Json.J rule = new Json.J(item);
            List<String> values = new ArrayList<>();
            for (Object value : rule.list("values")) values.add(String.valueOf(value));
            rules.add(new Rule(rule.str("attribute", ""), rule.str("operator", "in"), values, rule.str("result", "on")));
        }
        return rules;
    }
}
