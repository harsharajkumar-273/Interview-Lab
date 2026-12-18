import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Reference solution - sliding window maximum with bounded memory (Java).
 *
 * <p>Same design as the other references:
 * <ul>
 *   <li>{@code maxWindow} keeps a monotonic deque of indices whose values
 *       strictly decrease from the front. Each index is pushed once and popped
 *       once, so the scan is O(n) amortised even though the inner while loop is
 *       not O(1) per iteration - the total number of pops is bounded by the
 *       number of pushes;</li>
 *   <li>loop order: drop dominated candidates, append the new index, then evict
 *       the index that just fell out of the window ({@code <= i - size});</li>
 *   <li>{@code maxAt} scans its single window: O(size) per point query. A sparse
 *       table would answer in O(1) at O(n log n) build cost and 2x memory.</li>
 * </ul>
 *
 * <p>The deque is an {@code int[]} used as a ring: on a 50k series, boxing a
 * {@code Deque<Integer>} would dominate the run time of the whole case.
 */
public final class SlidingWindow {

    private double[] values = new double[0];
    private long operations = 0;

    public Map<String, Object> init(Object rawValues) {
        this.values = validatedValues(rawValues);
        this.operations = 0;
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("length", (long) values.length);
        return out;
    }

    public Map<String, Object> maxWindow(Object rawSize) {
        int width = validatedSize(rawSize);
        operations += 1;

        Map<String, Object> out = new LinkedHashMap<>();
        if (width > values.length) {
            out.put("maxima", new ArrayList<>()); // no complete window exists
            return out;
        }

        int count = values.length;
        int[] deque = new int[count];
        int head = 0;
        int tail = 0; // deque occupies deque[head .. tail-1]
        List<Object> maxima = new ArrayList<>(count - width + 1);

        for (int i = 0; i < count; i++) {
            double value = values[i];
            while (tail > head && values[deque[tail - 1]] <= value) tail -= 1; // dominated
            deque[tail] = i;
            tail += 1;
            if (deque[head] <= i - width) head += 1; // fell out of the window
            if (i >= width - 1) maxima.add(emitNumber(values[deque[head]]));
        }

        out.put("maxima", maxima);
        return out;
    }

    public Map<String, Object> maxAt(Object rawIndex, Object rawSize) {
        int start = validatedIndex(rawIndex);
        int width = validatedSize(rawSize);
        operations += 1;

        Map<String, Object> out = new LinkedHashMap<>();
        long stop = (long) start + (long) width;
        if (start < 0 || stop > values.length) {
            out.put("value", null); // out of range is a normal answer for a point query
            return out;
        }
        double best = values[start];
        for (int i = start + 1; i < stop; i++) if (values[i] > best) best = values[i];
        out.put("value", emitNumber(best));
        return out;
    }

    public Map<String, Object> state() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("operations", operations);
        return out;
    }

    // -------------------------------------------------------------- internals
    /** Integral values must reach the harness as integral JSON, not as 3.0. */
    private static Object emitNumber(double value) {
        if (value == Math.rint(value) && Math.abs(value) < 1e15) return (long) value;
        return value;
    }

    private static double[] validatedValues(Object raw) {
        if (!(raw instanceof List<?> list)) throw new IllegalArgumentException("values must be an array of numbers");
        double[] out = new double[list.size()];
        for (int i = 0; i < list.size(); i++) {
            Object item = list.get(i);
            if (!(item instanceof Number number)) {
                throw new IllegalArgumentException("values must be an array of numbers, element " + i + " is not a number");
            }
            double value = number.doubleValue();
            if (Double.isNaN(value) || Double.isInfinite(value)) {
                throw new IllegalArgumentException("values must be finite numbers, element " + i + " is not finite");
            }
            out[i] = value;
        }
        return out;
    }

    private static int validatedSize(Object raw) {
        if (!(raw instanceof Number number)) throw new IllegalArgumentException("size must be a positive integer");
        double value = number.doubleValue();
        if (Double.isNaN(value) || Double.isInfinite(value) || value != Math.rint(value)) {
            throw new IllegalArgumentException("size must be a whole number, got " + value);
        }
        if (value < 1) throw new IllegalArgumentException("size must be >= 1, got " + (long) value);
        return (int) value;
    }

    private static int validatedIndex(Object raw) {
        if (!(raw instanceof Number number)) throw new IllegalArgumentException("index must be an integer");
        double value = number.doubleValue();
        if (Double.isNaN(value) || Double.isInfinite(value) || value != Math.rint(value)) {
            throw new IllegalArgumentException("index must be a whole number, got " + value);
        }
        return (int) value;
    }
}
