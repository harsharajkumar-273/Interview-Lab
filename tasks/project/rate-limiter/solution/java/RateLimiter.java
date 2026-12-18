import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Reference solution - thread-safe multi-key token bucket rate limiter (Java).
 *
 * <p>Design notes worth saying out loud:
 * <ul>
 *   <li>the balance is continuous and the refill is computed lazily from the
 *       injected logical clock, capped at capacity, so a fraction of a token is
 *       never lost and a long idle period never overfills the bucket;</li>
 *   <li>{@code advanceClock} is the only time source - no {@code System.nanoTime}
 *       anywhere in this file;</li>
 *   <li>{@code acquire} is one indivisible read-decide-write, so it is
 *       {@code synchronized} on the limiter. A production limiter would keep the
 *       same critical section but shard it per key;</li>
 *   <li>eviction is lossless: a bucket is only dropped when it would already be
 *       full, so re-creating it at capacity is identical to having refilled it.</li>
 * </ul>
 *
 * <p>Mutating operations take raw JSON values so that this class - not the
 * adapter - stays the single place where validation and its error messages live.
 */
public final class RateLimiter {

    public static final int DEFAULT_CAPACITY = 10;
    public static final double DEFAULT_REFILL_PER_SECOND = 1.0;
    public static final long IDLE_TTL_MS = 60_000L;

    /** Slack for "at least N tokens" / "is full": buckets hold fractions. */
    private static final double EPS = 1e-9;

    private record Policy(int capacity, double refillPerSecond) {}

    private static final class Bucket {
        double tokens;
        long lastRefillMs;
        long lastTouchedMs;

        Bucket(double tokens, long nowMs) {
            this.tokens = tokens;
            this.lastRefillMs = nowMs;
            this.lastTouchedMs = nowMs;
        }
    }

    private final Map<String, Policy> policies = new HashMap<>();
    private final Map<String, Bucket> buckets = new HashMap<>();
    private long nowMs = 0;
    private long requests = 0;
    private long allowed = 0;
    private long rejected = 0;
    private long grantedTokens = 0;

    // ------------------------------------------------------------------- clock
    public synchronized Map<String, Object> advanceClock(Object rawMs) {
        long ms = requireInteger(rawMs, "advance_clock.ms must be an integer number of milliseconds");
        if (ms < 0) throw new IllegalArgumentException("advance_clock.ms must not be negative");
        nowMs += ms;
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("nowMs", nowMs);
        return out;
    }

    // ---------------------------------------------------------------- policies
    public synchronized Map<String, Object> configure(Object rawKey, Object rawCapacity, Object rawRefill) {
        // Validate everything before mutating: a rejected call leaves no trace.
        String key = requireText(rawKey, "configure.key must be a non-empty string");
        int capacity = (int) requireInteger(rawCapacity, "configure.capacity must be an integer >= 1");
        if (capacity < 1) throw new IllegalArgumentException("configure.capacity must be an integer >= 1");
        double refillPerSecond = requireNumber(rawRefill,
                "configure.refillPerSecond must be a finite number >= 0");
        if (!(refillPerSecond >= 0)) {  // also rejects NaN
            throw new IllegalArgumentException("configure.refillPerSecond must be a finite number >= 0");
        }

        policies.put(key, new Policy(capacity, refillPerSecond));
        buckets.remove(key);  // re-configuring starts that bucket over, full
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", Boolean.TRUE);
        return out;
    }

    // ----------------------------------------------------------------- acquire
    public synchronized Map<String, Object> acquire(Object rawKey, Object rawTokens) {
        String key = requireText(rawKey, "acquire.key must be a non-empty string");
        long tokens = requireInteger(rawTokens, "acquire.tokens must be a positive integer");

        Policy policy = policyFor(key);
        if (tokens < 1 || tokens > policy.capacity()) {
            throw new IllegalArgumentException(
                    "acquire.tokens must be between 1 and the bucket capacity (" + policy.capacity() + ")");
        }

        sweep();
        Bucket bucket = buckets.get(key);
        if (bucket == null) {
            bucket = new Bucket(policy.capacity(), nowMs);
            buckets.put(key, bucket);
        }
        refill(bucket, policy);
        bucket.lastTouchedMs = nowMs;

        requests += 1;
        Map<String, Object> out = new LinkedHashMap<>();
        if (bucket.tokens + EPS >= tokens) {
            bucket.tokens = Math.max(0.0, bucket.tokens - tokens);
            allowed += 1;
            grantedTokens += tokens;
            out.put("allowed", Boolean.TRUE);
            out.put("remaining", whole(bucket.tokens));
            return out;
        }

        rejected += 1;
        out.put("allowed", Boolean.FALSE);
        out.put("remaining", whole(bucket.tokens));
        if (policy.refillPerSecond() > 0) {
            // Round up: a hint a fraction of a millisecond early gets refused again.
            double needed = tokens - bucket.tokens;
            out.put("retryAfterMs", Math.max(0L, (long) Math.ceil(needed * 1000.0 / policy.refillPerSecond() - EPS)));
        }
        return out;
    }

    // ------------------------------------------------------------ introspection
    public synchronized Map<String, Object> state(String key) {
        sweep();
        if (key != null) {
            Policy policy = policyFor(key);
            Bucket bucket = buckets.get(key);
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("key", key);
            out.put("configured", policies.containsKey(key));
            out.put("tracked", bucket != null);
            out.put("capacity", (long) policy.capacity());
            out.put("refillPerSecond", policy.refillPerSecond());
            out.put("remaining", bucket == null ? (long) policy.capacity() : whole(project(bucket, policy)));
            out.put("nowMs", nowMs);
            return out;
        }

        List<String> keys = new ArrayList<>(policies.keySet());
        keys.sort(null);
        List<String> tracked = new ArrayList<>(buckets.keySet());
        tracked.sort(null);
        Map<String, Object> remaining = new LinkedHashMap<>();
        for (String trackedKey : tracked) {
            remaining.put(trackedKey, whole(project(buckets.get(trackedKey), policyFor(trackedKey))));
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("keys", keys);
        out.put("configured", (long) keys.size());
        out.put("tracked", tracked);
        out.put("remaining", remaining);
        return out;
    }

    public synchronized Map<String, Object> audit() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("requests", requests);
        out.put("allowed", allowed);
        out.put("rejected", rejected);
        out.put("grantedTokens", grantedTokens);
        return out;
    }

    // ------------------------------------------------------------------ helpers
    private Policy policyFor(String key) {
        Policy policy = policies.get(key);
        return policy != null ? policy : new Policy(DEFAULT_CAPACITY, DEFAULT_REFILL_PER_SECOND);
    }

    private void refill(Bucket bucket, Policy policy) {
        long elapsed = nowMs - bucket.lastRefillMs;
        if (elapsed <= 0) return;
        bucket.tokens = Math.min((double) policy.capacity(), bucket.tokens + elapsed * policy.refillPerSecond() / 1000.0);
        bucket.lastRefillMs = nowMs;
    }

    /** Balance this bucket would have at {@code now}, without mutating it. */
    private double project(Bucket bucket, Policy policy) {
        long elapsed = nowMs - bucket.lastRefillMs;
        if (elapsed <= 0) return bucket.tokens;
        return Math.min((double) policy.capacity(), bucket.tokens + elapsed * policy.refillPerSecond() / 1000.0);
    }

    /** Drop buckets that are idle past the TTL <em>and</em> would be full anyway. */
    private void sweep() {
        if (buckets.isEmpty()) return;
        for (String key : new ArrayList<>(buckets.keySet())) {
            Bucket bucket = buckets.get(key);
            if (nowMs - bucket.lastTouchedMs < IDLE_TTL_MS) continue;
            Policy policy = policyFor(key);
            if (project(bucket, policy) + EPS >= policy.capacity()) buckets.remove(key);
        }
    }

    private static long whole(double tokens) {
        return (long) Math.floor(tokens + EPS);
    }

    private static String requireText(Object value, String message) {
        if (!(value instanceof String text) || text.trim().isEmpty()) throw new IllegalArgumentException(message);
        return text;
    }

    private static long requireInteger(Object value, String message) {
        if (!(value instanceof Number number)) throw new IllegalArgumentException(message);
        double asDouble = number.doubleValue();
        if (Double.isNaN(asDouble) || Double.isInfinite(asDouble) || asDouble != Math.rint(asDouble)) {
            throw new IllegalArgumentException(message);
        }
        return (long) asDouble;
    }

    private static double requireNumber(Object value, String message) {
        if (!(value instanceof Number number)) throw new IllegalArgumentException(message);
        double asDouble = number.doubleValue();
        if (Double.isNaN(asDouble) || Double.isInfinite(asDouble)) throw new IllegalArgumentException(message);
        return asDouble;
    }
}
