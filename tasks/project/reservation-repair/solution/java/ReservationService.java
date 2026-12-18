import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Reference solution - reservation service with detect / repair / prevent (Java).
 *
 * <p>The reservation set is the source of truth and the ledger is a cache of it, so
 * every repair rewrites the ledger and never edits a reservation to match it.
 * {@code repair} plans against a copy of the state and commits only when
 * {@code dryRun} is false, which makes "a dry run mutates nothing" structural.
 *
 * <p>One monitor covers the reserve path, so the capacity check and the append are a
 * single read-modify-write and concurrent callers cannot oversell a SKU.
 */
public final class ReservationService {

    private static final String[] ISSUE_TYPES = {
        "double_booked", "ledger_mismatch", "orphaned_reservation",
        "duplicate_idempotency_key", "invalid_reservation",
    };

    private static final class Reservation {
        final String id;
        final String sku;
        final long qty;
        final long createdAt;

        Reservation(String id, String sku, long qty, long createdAt) {
            this.id = id;
            this.sku = sku;
            this.qty = qty;
            this.createdAt = createdAt;
        }
    }

    /** sku -> {onHand, reserved}. The catalog the service is deployed with. */
    private final Map<String, long[]> inventory = new LinkedHashMap<>();
    private final List<Reservation> reservations = new ArrayList<>();
    private final List<Long> quarantined = new ArrayList<>();
    private final Map<String, Map<String, Object>> replay = new HashMap<>();
    private long clock = 1;
    private long accepted = 0;
    private long rejected = 0;
    private long replayed = 0;
    private long auto = 0;

    public ReservationService() {
        inventory.put("sku-chair", new long[] {10, 0});
        inventory.put("sku-desk", new long[] {4, 0});
    }

    // ---------------------------------------------------------------------- load
    public synchronized Map<String, Object> loadState(Object rawReservations, Object rawInventory) {
        Map<String, long[]> parsed = parseInventory(rawInventory);
        if (!(rawReservations instanceof List<?> list)) {
            throw new IllegalArgumentException("reservations must be an array of reservation records");
        }

        List<Reservation> records = new ArrayList<>();
        List<Long> quarantinedIndexes = new ArrayList<>();
        long maxCreatedAt = 0;
        for (int index = 0; index < list.size(); index++) {
            Object raw = list.get(index);
            if (!(raw instanceof Map<?, ?>)) {
                quarantinedIndexes.add((long) index);
                continue;
            }
            Json.J fields = new Json.J(raw);
            String status = classifyStatus(fields);
            if (status == null) {
                quarantinedIndexes.add((long) index);
            } else if (status.equals("confirmed")) {
                Reservation record = new Reservation(
                        fields.str("id"), fields.str("sku"),
                        fields.asLong("qty"), fields.asLong("createdAt"));
                records.add(record);
                maxCreatedAt = Math.max(maxCreatedAt, record.createdAt);
            }
        }

        inventory.clear();
        inventory.putAll(parsed);
        reservations.clear();
        reservations.addAll(records);
        quarantined.clear();
        quarantined.addAll(quarantinedIndexes);
        replay.clear();
        accepted = 0;
        rejected = 0;
        replayed = 0;
        auto = 0;
        clock = Math.max(maxCreatedAt + 1, 1);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", Boolean.TRUE);
        out.put("reservations", (long) records.size());
        out.put("inventory", (long) parsed.size());
        return out;
    }

    // -------------------------------------------------------------------- detect
    public synchronized Map<String, Object> audit() {
        List<Map<String, Object>> issues = new ArrayList<>();

        Map<String, Long> counts = new LinkedHashMap<>();
        for (Reservation record : reservations) counts.merge(record.id, 1L, Long::sum);
        for (Map.Entry<String, Long> entry : counts.entrySet()) {
            if (entry.getValue() > 1) {
                Map<String, Object> issue = new LinkedHashMap<>();
                issue.put("type", "duplicate_idempotency_key");
                issue.put("reservationId", entry.getKey());
                issue.put("count", entry.getValue());
                issues.add(issue);
            }
        }

        for (Long index : quarantined) {
            Map<String, Object> issue = new LinkedHashMap<>();
            issue.put("type", "invalid_reservation");
            issue.put("index", index);
            issues.add(issue);
        }

        for (Reservation record : reservations) {
            if (!inventory.containsKey(record.sku)) {
                Map<String, Object> issue = new LinkedHashMap<>();
                issue.put("type", "orphaned_reservation");
                issue.put("reservationId", record.id);
                issues.add(issue);
            }
        }

        for (String sku : sortedSkus(inventory)) {
            long committed = committed(sku, reservations);
            long[] entry = inventory.get(sku);
            if (entry[1] != committed) {
                Map<String, Object> issue = new LinkedHashMap<>();
                issue.put("type", "ledger_mismatch");
                issue.put("sku", sku);
                issue.put("recorded", entry[1]);
                issue.put("expected", committed);
                issues.add(issue);
            }
            if (committed > entry[0]) {
                Map<String, Object> issue = new LinkedHashMap<>();
                issue.put("type", "double_booked");
                issue.put("sku", sku);
                issue.put("committed", committed);
                issue.put("onHand", entry[0]);
                issues.add(issue);
            }
        }

        issues.sort(ReservationService::compareIssue);
        Map<String, Object> summary = new LinkedHashMap<>();
        for (String type : ISSUE_TYPES) summary.put(type, 0L);
        for (Map<String, Object> issue : issues) {
            String type = (String) issue.get("type");
            summary.put(type, ((Long) summary.get(type)) + 1);
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("issues", issues);
        out.put("summary", summary);
        return out;
    }

    // -------------------------------------------------------------------- repair
    public synchronized Map<String, Object> repair(boolean dryRun) {
        Map<String, long[]> plannedInventory = new LinkedHashMap<>();
        for (Map.Entry<String, long[]> entry : inventory.entrySet()) {
            plannedInventory.put(entry.getKey(), new long[] {entry.getValue()[0], entry.getValue()[1]});
        }
        List<Reservation> plannedRecords = new ArrayList<>(reservations);
        List<Map<String, Object>> actions = planRepair(plannedInventory, plannedRecords);

        List<Map<String, Object>> sorted = new ArrayList<>(actions);
        sorted.sort(ReservationService::compareIssue);

        if (!dryRun) {
            inventory.clear();
            for (Map.Entry<String, long[]> entry : plannedInventory.entrySet()) {
                inventory.put(entry.getKey(), entry.getValue());
            }
            reservations.clear();
            reservations.addAll(plannedRecords);
            for (Map<String, Object> action : actions) {
                Object type = action.get("type");
                if ("drop_duplicate_reservation".equals(type)
                        || "release_orphaned_reservation".equals(type)
                        || "release_reservation".equals(type)) {
                    // A released reservation is no longer a response we can replay.
                    replay.remove((String) action.get("reservationId"));
                }
            }
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("repaired", dryRun ? 0L : (long) actions.size());
        out.put("skipped", (long) quarantined.size());
        out.put("actions", sorted);
        return out;
    }

    private List<Map<String, Object>> planRepair(Map<String, long[]> planned, List<Reservation> records) {
        List<Map<String, Object>> actions = new ArrayList<>();

        // 1. Duplicate idempotency keys: keep the first occurrence, drop the rest.
        java.util.Set<String> seen = new java.util.HashSet<>();
        List<Reservation> kept = new ArrayList<>();
        for (Reservation record : records) {
            if (!seen.add(record.id)) {
                actions.add(action("drop_duplicate_reservation", record.id));
                continue;
            }
            kept.add(record);
        }
        replaceAll(records, kept);

        // 2. Orphans point at a SKU that no longer exists: release them.
        kept = new ArrayList<>();
        for (Reservation record : records) {
            if (!planned.containsKey(record.sku)) {
                actions.add(action("release_orphaned_reservation", record.id));
                continue;
            }
            kept.add(record);
        }
        replaceAll(records, kept);

        // 3. Oversell: release newest first until the SKU fits.
        for (String sku : sortedSkus(planned)) {
            long onHand = planned.get(sku)[0];
            long committed = committed(sku, records);
            while (committed > onHand) {
                Reservation victim = null;
                for (Reservation record : records) {
                    if (!record.sku.equals(sku)) continue;
                    if (victim == null
                            || record.createdAt > victim.createdAt
                            || (record.createdAt == victim.createdAt && record.id.compareTo(victim.id) > 0)) {
                        victim = record;
                    }
                }
                if (victim == null) break;
                records.remove(victim);
                committed -= victim.qty;
                actions.add(action("release_reservation", victim.id));
            }
        }

        // 4. Reconcile the ledger against the reservation set we just repaired.
        for (String sku : sortedSkus(planned)) {
            long committed = committed(sku, records);
            long[] entry = planned.get(sku);
            if (entry[1] != committed) {
                entry[1] = committed;
                Map<String, Object> action = new LinkedHashMap<>();
                action.put("type", "reconcile_ledger");
                action.put("sku", sku);
                actions.add(action);
            }
        }

        return actions;
    }

    // ------------------------------------------------------------------- reserve
    public synchronized Map<String, Object> reserve(Object rawSku, Object rawQty, Object rawKey) {
        String sku = validateSku(rawSku);
        long qty = validateQty(rawQty);
        String key = rawKey == null ? null : validateKey(rawKey);

        if (key != null) {
            Map<String, Object> cached = replay.get(key);
            if (cached != null) {
                if (!key.equals(cached.get("reservationId"))
                        || !sku.equals(cached.get("sku"))
                        || qty != (Long) cached.get("qty")) {
                    throw new IllegalArgumentException(
                            "reservationId \"" + key + "\" was already used for a different request");
                }
                replayed += 1;
                return new LinkedHashMap<>(cached);
            }
            for (Reservation record : reservations) {
                if (record.id.equals(key)) {
                    throw new IllegalArgumentException("reservationId \"" + key + "\" already exists in the ledger");
                }
            }
        }

        long committed = committed(sku, reservations);
        if (!inventory.containsKey(sku)) {
            rejected += 1;
            return rejection("unknown_sku", key, sku, qty, 0);
        }
        if (committed + qty > inventory.get(sku)[0]) {
            rejected += 1;
            return rejection("insufficient_inventory", key, sku, qty, committed);
        }

        String newId = key != null ? key : nextId();
        reservations.add(new Reservation(newId, sku, qty, clock));
        clock += 1;
        inventory.get(sku)[1] += qty;
        accepted += 1;

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("accepted", Boolean.TRUE);
        response.put("reason", "reserved");
        response.put("reservationId", newId);
        response.put("sku", sku);
        response.put("qty", qty);
        response.put("committed", committed + qty);
        if (key != null) replay.put(key, new LinkedHashMap<>(response));
        return response;
    }

    // --------------------------------------------------------------------- clock
    public synchronized Map<String, Object> advanceClock(Object rawTicks) {
        if (!(rawTicks instanceof Long ticks) || ticks < 0) {
            throw new IllegalArgumentException("ticks must be a non-negative integer, got " + rawTicks);
        }
        clock += ticks;
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("clock", clock);
        return out;
    }

    // --------------------------------------------------------------------- state
    public synchronized Map<String, Object> snapshot() {
        List<Object> inventoryOut = new ArrayList<>();
        for (String sku : sortedSkus(inventory)) {
            long[] entry = inventory.get(sku);
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("sku", sku);
            row.put("onHand", entry[0]);
            row.put("reserved", entry[1]);
            inventoryOut.add(row);
        }

        List<Reservation> ordered = new ArrayList<>(reservations);
        ordered.sort(Comparator.comparing((Reservation record) -> record.id));
        List<Object> reservationsOut = new ArrayList<>();
        for (Reservation record : ordered) {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("id", record.id);
            row.put("sku", record.sku);
            row.put("qty", record.qty);
            row.put("createdAt", record.createdAt);
            reservationsOut.add(row);
        }

        Map<String, Object> counters = new LinkedHashMap<>();
        counters.put("accepted", accepted);
        counters.put("rejected", rejected);
        counters.put("replayed", replayed);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("inventory", inventoryOut);
        out.put("reservations", reservationsOut);
        out.put("quarantined", new ArrayList<Object>(quarantined));
        out.put("counters", counters);
        return out;
    }

    // ------------------------------------------------------------------- helpers
    private long committed(String sku, List<Reservation> records) {
        long total = 0;
        for (Reservation record : records) {
            if (record.sku.equals(sku)) total += record.qty;
        }
        return total;
    }

    private String nextId() {
        for (;;) {
            auto += 1;
            String candidate = "auto-" + auto;
            boolean taken = false;
            for (Reservation record : reservations) taken |= record.id.equals(candidate);
            if (!taken) return candidate;
        }
    }

    private static Map<String, Object> rejection(String reason, String key, String sku, long qty, long committed) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("accepted", Boolean.FALSE);
        out.put("reason", reason);
        out.put("reservationId", key);
        out.put("sku", sku);
        out.put("qty", qty);
        out.put("committed", committed);
        return out;
    }

    private static Map<String, Object> action(String type, String reservationId) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("type", type);
        out.put("reservationId", reservationId);
        return out;
    }

    private static void replaceAll(List<Reservation> target, List<Reservation> next) {
        target.clear();
        target.addAll(next);
    }

    private static List<String> sortedSkus(Map<String, long[]> source) {
        List<String> skus = new ArrayList<>(source.keySet());
        skus.sort(Comparator.naturalOrder());
        return skus;
    }

    private static Object targetRaw(Map<String, Object> entry) {
        if (entry.containsKey("sku")) return entry.get("sku");
        if (entry.containsKey("reservationId")) return entry.get("reservationId");
        return entry.get("index");
    }

    private static int compareIssue(Map<String, Object> a, Map<String, Object> b) {
        int byType = ((String) a.get("type")).compareTo((String) b.get("type"));
        if (byType != 0) return byType;
        Object left = targetRaw(a);
        Object right = targetRaw(b);
        if (left instanceof Long x && right instanceof Long y) return Long.compare(x, y);
        return String.valueOf(left).compareTo(String.valueOf(right));
    }

    /** null = invalid, "released" = inactive, "confirmed" = stored. */
    private static String classifyStatus(Json.J fields) {
        Object id = fields.raw("id");
        Object sku = fields.raw("sku");
        Object qty = fields.raw("qty");
        Object status = fields.raw("status");
        Object createdAt = fields.raw("createdAt");
        if (!(id instanceof String idText && !idText.isEmpty())) return null;
        if (!(sku instanceof String skuText && !skuText.isEmpty())) return null;
        if (!(qty instanceof Long qtyValue) || qtyValue <= 0) return null;
        if (!"confirmed".equals(status) && !"released".equals(status)) return null;
        if (!(createdAt instanceof Long createdValue) || createdValue < 0) return null;
        return (String) status;
    }

    private static Map<String, long[]> parseInventory(Object rawInventory) {
        if (!(rawInventory instanceof Map<?, ?>)) {
            throw new IllegalArgumentException("inventory must be an object of sku -> {onHand, reserved}");
        }
        Map<String, long[]> parsed = new LinkedHashMap<>();
        for (Map.Entry<?, ?> entry : ((Map<?, ?>) rawInventory).entrySet()) {
            String sku = String.valueOf(entry.getKey());
            if (sku.isEmpty() || !(entry.getValue() instanceof Map<?, ?> row)) {
                throw new IllegalArgumentException(
                        "inventory entry \"" + sku + "\" must be an object with onHand and reserved");
            }
            Json.J fields = new Json.J(row);
            long onHand = requireCount(fields.raw("onHand"), sku, "onHand");
            long reserved = requireCount(fields.raw("reserved"), sku, "reserved");
            parsed.put(sku, new long[] {onHand, reserved});
        }
        return parsed;
    }

    private static long requireCount(Object raw, String sku, String field) {
        if (!(raw instanceof Long value) || value < 0) {
            throw new IllegalArgumentException(
                    "inventory entry \"" + sku + "\" needs a non-negative integer " + field);
        }
        return (Long) raw;
    }

    private static String validateSku(Object raw) {
        if (!(raw instanceof String sku) || sku.isEmpty()) {
            throw new IllegalArgumentException("sku must be a non-empty string, got " + raw);
        }
        return sku;
    }

    private static long validateQty(Object raw) {
        if (!(raw instanceof Long qty) || qty < 1) {
            throw new IllegalArgumentException("qty must be an integer >= 1, got " + raw);
        }
        return qty;
    }

    private static String validateKey(Object raw) {
        if (!(raw instanceof String key) || key.isEmpty()) {
            throw new IllegalArgumentException("reservationId must be a non-empty string, got " + raw);
        }
        return key;
    }
}
