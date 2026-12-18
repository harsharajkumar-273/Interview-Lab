import java.util.Map;

/**
 * LRU cache - YOUR IMPLEMENTATION GOES HERE.
 *
 * <p>Read spec.md for the full contract. {@code Adapter} talks to this class; you
 * may restructure it (add classes/files) as long as {@code dispatch} keeps
 * working.
 *
 * <p>Questions worth answering before you write code (also worth saying out
 * loud):
 * <ol>
 *   <li>A HashMap alone gives O(1) lookup but not O(1) recency. What second
 *       structure makes "promote this key" and "drop the oldest key" constant
 *       time, and what invariant keeps the two agreeing?</li>
 *   <li>Which of your operations are allowed to change recency order?</li>
 *   <li>What is capacity 0, and what should put() report there?</li>
 * </ol>
 *
 * <p>Return values are built with {@link java.util.LinkedHashMap}:
 * {@code put("size", (long) n)}, {@code put("evicted", keyOrNull)}. Integral
 * numbers must be emitted as integral values, so box counts as {@code Long}.
 */
public final class LruCache {

    private int capacity = 0;

    /**
     * Set the capacity and clear the cache.
     *
     * @return {ok: true, capacity: int}. Throw IllegalArgumentException for a
     *         fractional or negative capacity, with "capacity" in the message.
     */
    public Map<String, Object> configure(double capacity) {
        // TODO: validate, then reset both the lookup table and the recency list.
        throw new UnsupportedOperationException("configure is not implemented yet");
    }

    /**
     * Insert or update one entry.
     *
     * @return {size: int, evicted: key-or-null}. Reject a bad key with
     *         "key must be" in the message; capacity 0 stores nothing and
     *         reports the discarded key.
     */
    public Map<String, Object> put(String key, Object value) {
        // TODO: update-in-place + promote, otherwise insert; evict the tail when full.
        throw new UnsupportedOperationException("put is not implemented yet");
    }

    /**
     * Drop one entry if present.
     *
     * @return {deleted: bool, size: int}. An absent key is a normal outcome - do
     *         not throw.
     */
    public Map<String, Object> delete(String key) {
        // TODO: remove from both structures and report whether it was there.
        throw new UnsupportedOperationException("delete is not implemented yet");
    }

    /**
     * Look one entry up.
     *
     * @return {found: bool, value: any}. A hit promotes; a miss leaves recency
     *         order untouched.
     */
    public Map<String, Object> get(String key) {
        // TODO: look up first, promote second.
        throw new UnsupportedOperationException("get is not implemented yet");
    }

    /**
     * Inspection hook. O(size) is fine here.
     *
     * @return {size: int, order: [key, ...]} from most to least recently used.
     */
    public Map<String, Object> state() {
        // TODO: walk the recency list from the MRU end.
        throw new UnsupportedOperationException("state is not implemented yet");
    }
}
