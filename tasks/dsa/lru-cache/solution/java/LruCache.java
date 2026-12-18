import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Reference solution - LRU cache with O(1) operations (Java).
 *
 * <p>Two structures, one invariant:
 * <ul>
 *   <li>{@code HashMap} gives O(1) key to node lookup;</li>
 *   <li>a doubly linked list threaded through those same nodes gives O(1)
 *       promote and O(1) drop-the-tail;</li>
 *   <li>sentinel head/tail nodes remove every {@code null} check from the
 *       pointer surgery - two extra objects for branch-free unlink;</li>
 *   <li>{@code get} looks up, and only a hit promotes: that statement order is
 *       the "a miss never reorders" requirement.</li>
 * </ul>
 *
 * <p>Not thread safe by design - see spec.md non-goals. Wrapping each method in
 * a monitor would make every operation contend on one lock; a real serving cache
 * would shard the structure instead.
 */
public final class LruCache {

    /** One cache entry, doubly linked into the recency list. */
    private static final class Node {
        final String key;
        Object value;
        Node prev;
        Node next;

        Node(String key, Object value) {
            this.key = key;
            this.value = value;
        }
    }

    private int capacity = 0;
    private final Map<String, Node> nodes = new HashMap<>();
    private final Node head = new Node(null, null); // head.next is the MRU node
    private final Node tail = new Node(null, null); // tail.prev is the LRU node

    public LruCache() {
        head.next = tail;
        tail.prev = head;
    }

    // ---------------------------------------------------------------- config
    public Map<String, Object> configure(double capacity) {
        this.capacity = validatedCapacity(capacity);
        nodes.clear();
        head.next = tail;
        tail.prev = head;
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", Boolean.TRUE);
        out.put("capacity", (long) this.capacity);
        return out;
    }

    // ---------------------------------------------------------------- writes
    public Map<String, Object> put(String key, Object value) {
        requireKey(key);

        Node existing = nodes.get(key);
        if (existing != null) {
            existing.value = value;
            moveToFront(existing);
            return putResult(nodes.size(), null);
        }

        if (capacity == 0) {
            // Nothing is storable: the key we were handed is discarded at once.
            return putResult(0, key);
        }

        String evicted = null;
        if (nodes.size() >= capacity) {
            Node lru = tail.prev;
            unlink(lru);
            nodes.remove(lru.key);
            evicted = lru.key;
        }

        Node node = new Node(key, value);
        nodes.put(key, node);
        pushFront(node);
        return putResult(nodes.size(), evicted);
    }

    public Map<String, Object> delete(String key) {
        requireKey(key);
        Node node = nodes.remove(key);
        Map<String, Object> out = new LinkedHashMap<>();
        if (node == null) {
            out.put("deleted", Boolean.FALSE);
            out.put("size", (long) nodes.size());
            return out;
        }
        unlink(node);
        out.put("deleted", Boolean.TRUE);
        out.put("size", (long) nodes.size());
        return out;
    }

    // ----------------------------------------------------------------- reads
    public Map<String, Object> get(String key) {
        requireKey(key);
        Node node = nodes.get(key);
        Map<String, Object> out = new LinkedHashMap<>();
        if (node == null) {
            out.put("found", Boolean.FALSE);
            out.put("value", null);
            return out;
        }
        moveToFront(node);
        out.put("found", Boolean.TRUE);
        out.put("value", node.value);
        return out;
    }

    /** Inspection hook: O(size) walk from most to least recently used. */
    public Map<String, Object> state() {
        java.util.List<Object> order = new java.util.ArrayList<>(nodes.size());
        for (Node node = head.next; node != tail; node = node.next) order.add(node.key);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("size", (long) nodes.size());
        out.put("order", order);
        return out;
    }

    // -------------------------------------------------------------- internals
    private void unlink(Node node) {
        node.prev.next = node.next;
        node.next.prev = node.prev;
        node.prev = null;
        node.next = null;
    }

    private void pushFront(Node node) {
        node.prev = head;
        node.next = head.next;
        head.next.prev = node;
        head.next = node;
    }

    private void moveToFront(Node node) {
        if (head.next == node) return; // already MRU
        unlink(node);
        pushFront(node);
    }

    private static Map<String, Object> putResult(int size, String evicted) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("size", (long) size);
        out.put("evicted", evicted);
        return out;
    }

    private static int validatedCapacity(double value) {
        if (Double.isNaN(value) || Double.isInfinite(value) || value != Math.rint(value)) {
            throw new IllegalArgumentException("capacity must be a whole number, got " + value);
        }
        if (value < 0) throw new IllegalArgumentException("capacity must be non-negative, got " + value);
        return (int) value;
    }

    private static void requireKey(String key) {
        if (key == null || key.isEmpty()) throw new IllegalArgumentException("key must be a non-empty string");
    }
}
