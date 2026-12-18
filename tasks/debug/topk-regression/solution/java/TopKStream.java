import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Reference solution - top-K frequent items in a stream (Java).
 *
 * <p>Same split as the other references: a {@code HashMap} owns the counts and
 * {@code top} imposes the order.
 *
 * <p>The tie-break is the point: the comparator orders by count descending and
 * then by {@code String.compareTo} ascending, so the ordering is a total order
 * over (count, item). The result therefore depends only on the counters, never
 * on insertion order or on {@code HashMap} iteration order - which is what makes
 * two replicas print the same leaderboard.
 *
 * <p>{@code top} is O(d log d). A bounded heap of size k would be O(d log k);
 * that is the optimisation once a profile shows k &lt;&lt; d, and it needs an
 * inverted comparator that is easy to get subtly wrong, so it is not the first
 * version.
 */
public final class TopKStream {

    private final Map<String, Long> counts = new HashMap<>();
    private long total = 0;

    public Map<String, Object> push(String item, Object rawCount) {
        // Validate before mutating: a rejected push must be a no-op.
        requireItem(item);
        long increment = validatedCount(rawCount);

        long next = counts.getOrDefault(item, 0L) + increment;
        counts.put(item, next);
        total += increment;

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("count", next);
        out.put("distinct", (long) counts.size());
        return out;
    }

    public Map<String, Object> top(Object rawK) {
        int limit = validatedK(rawK);

        List<Map.Entry<String, Long>> ordered = new ArrayList<>(counts.entrySet());
        ordered.sort((a, b) -> {
            int byCount = Long.compare(b.getValue(), a.getValue()); // count descending
            if (byCount != 0) return byCount;
            return a.getKey().compareTo(b.getKey()); // then item ascending
        });

        List<Object> items = new ArrayList<>(Math.min(limit, ordered.size()));
        for (int i = 0; i < limit && i < ordered.size(); i++) {
            Map.Entry<String, Long> entry = ordered.get(i);
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("item", entry.getKey());
            row.put("count", entry.getValue());
            items.add(row);
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("items", items);
        return out;
    }

    public Map<String, Object> state() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("distinct", (long) counts.size());
        out.put("total", total);
        return out;
    }

    private static void requireItem(String item) {
        if (item == null || item.isEmpty()) throw new IllegalArgumentException("item must be a non-empty string");
    }

    private static long validatedCount(Object raw) {
        if (raw == null) return 1L; // omitted increment means one occurrence
        if (!(raw instanceof Number number)) throw new IllegalArgumentException("count must be an integer >= 1");
        double value = number.doubleValue();
        if (value != Math.rint(value)) throw new IllegalArgumentException("count must be a whole number, got " + value);
        if (value < 1) throw new IllegalArgumentException("count must be >= 1, got " + (long) value);
        return (long) value;
    }

    private static int validatedK(Object raw) {
        if (!(raw instanceof Number number)) {
            throw new IllegalArgumentException("k must be a non-negative integer");
        }
        double value = number.doubleValue();
        if (value != Math.rint(value)) throw new IllegalArgumentException("k must be a whole number, got " + value);
        if (value < 0) throw new IllegalArgumentException("k must be >= 0, got " + (long) value);
        return (int) value;
    }
}
