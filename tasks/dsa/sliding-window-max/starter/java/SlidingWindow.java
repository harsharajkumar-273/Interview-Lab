import java.util.Map;

/**
 * Sliding window maximum - YOUR IMPLEMENTATION GOES HERE.
 *
 * <p>Read spec.md for the full contract. {@code Adapter} talks to this class; you
 * may restructure it (add classes/files) as long as {@code dispatch} keeps
 * working.
 *
 * <p>Questions worth answering before you write code (also worth saying out
 * loud):
 * <ol>
 *   <li>Which candidates can still become the maximum of a later window, and
 *       which can be discarded the moment a bigger value arrives?</li>
 *   <li>What is the loop order - discard, append, evict - and which of those
 *       comparisons is strict?</li>
 *   <li>What do size 1, size n and size n + 1 return?</li>
 *   <li>Which queries advance {@code operations}, and which must not?</li>
 * </ol>
 *
 * <p>Integral results must reach the harness as integral JSON, so box whole
 * numbers as {@code Long} rather than emitting {@code 3.0}.
 */
public final class SlidingWindow {

    /**
     * Replace the series and reset the operation counter.
     *
     * @return {length: int}. Throw IllegalArgumentException with "values" in the
     *         message for a non-array or a non-numeric element.
     */
    public Map<String, Object> init(Object rawValues) {
        // TODO: validate, store, reset the counter.
        throw new UnsupportedOperationException("init is not implemented yet");
    }

    /**
     * Maximum of every window of {@code size}, left to right.
     *
     * @return {maxima: [number]} with n - size + 1 entries, or an empty array
     *         when size &gt; n. Must be O(n) in the series length.
     */
    public Map<String, Object> maxWindow(Object rawSize) {
        // TODO: validate size ("size"), count the call, then one linear pass with
        //       a monotonic structure of candidate indices.
        throw new UnsupportedOperationException("maxWindow is not implemented yet");
    }

    /**
     * Maximum of the single window starting at {@code index}.
     *
     * @return {value: number | null}; null when the window is not entirely
     *         inside the series.
     */
    public Map<String, Object> maxAt(Object rawIndex, Object rawSize) {
        // TODO: validate index ("index") and size ("size"); out of range is a
        //       normal answer, not an error.
        throw new UnsupportedOperationException("maxAt is not implemented yet");
    }

    /** @return {operations: accepted window queries since the last init}. */
    public Map<String, Object> state() {
        // TODO: report the counter.
        throw new UnsupportedOperationException("state is not implemented yet");
    }
}
