import java.util.Map;

/**
 * Top-K frequent items - YOUR IMPLEMENTATION GOES HERE.
 *
 * <p>Read spec.md for the full contract. {@code Adapter} talks to this class; you
 * may restructure it (add classes/files) as long as {@code dispatch} keeps
 * working.
 *
 * <p>Questions worth answering before you write code (also worth saying out
 * loud):
 * <ol>
 *   <li>Which structure owns the counts, and which decision owns the order?</li>
 *   <li>What is the total order you return - write the comparator down,
 *       tie-break included - and why must it not depend on insertion order?</li>
 *   <li>Where does validation go, relative to the counters you mutate?</li>
 * </ol>
 *
 * <p>Return rows as {@link java.util.LinkedHashMap}s with {@code put("count",
 * (long) n)} - integral counters must stay integral.
 */
public final class TopKStream {

    /**
     * Add `count` occurrences of `item` (1 when omitted).
     *
     * @return {count: this item's new total, distinct: items seen}. Reject a bad
     *         item ("item") or increment ("count") before touching any counter.
     */
    public Map<String, Object> push(String item, Object rawCount) {
        // TODO: validate, then accumulate the count and the running total.
        throw new UnsupportedOperationException("push is not implemented yet");
    }

    /**
     * At most k entries, count descending then item ascending.
     *
     * @return {items: [{item, count}, ...]}. k = 0 is legal, k larger than the
     *         distinct count is legal, negative is not.
     */
    public Map<String, Object> top(Object rawK) {
        // TODO: build the total order (count desc, then String.compareTo asc) and take k.
        throw new UnsupportedOperationException("top is not implemented yet");
    }

    /**
     * @return {distinct: items seen, total: occurrences pushed}.
     */
    public Map<String, Object> state() {
        // TODO: report the counters.
        throw new UnsupportedOperationException("state is not implemented yet");
    }
}
