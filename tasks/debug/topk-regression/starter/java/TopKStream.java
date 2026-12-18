import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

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
            return Long.compare(b.getValue(), a.getValue()); // count descending
        });

        List<Object> items = new ArrayList<>(Math.min(limit, ordered.size()));
        for (int i = 0; i < ordered.size(); i++) {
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
