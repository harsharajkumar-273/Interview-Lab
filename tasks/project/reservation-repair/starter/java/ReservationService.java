import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Reservation service - YOUR IMPLEMENTATION GOES HERE.
 *
 * <p>Read spec.md for the full contract. {@code Adapter} talks to this class; you may
 * restructure it (add classes/files) as long as {@code dispatch} keeps working.
 *
 * <p>Design questions worth answering before you write code (and out loud):
 * <ol>
 *   <li>Which of the two structures is the source of truth, and which is a cache?</li>
 *   <li>What is the complete list of inconsistency classes, and what identifies each
 *       one in a stable, assertable way?</li>
 *   <li>How do you make "a dry run mutates nothing" true by construction?</li>
 *   <li>In what order must the repairs run so a second pass finds nothing to do?</li>
 *   <li>Where does the monitor go so the capacity check and the append are atomic?</li>
 * </ol>
 */
public final class ReservationService {

    // Hint (reshape freely): sku -> {onHand, reserved}, the reservations, the quarantined
    // indexes, the idempotency cache and the logical clock.
    public ReservationService() {
        // The catalog the service is deployed with; loadState replaces it outright.
    }

    /** Replace the catalog and the reservation set; quarantine broken records. */
    public synchronized Map<String, Object> loadState(Object rawReservations, Object rawInventory) {
        throw new UnsupportedOperationException("loadState is not implemented yet");
    }

    /** {issues, summary} - never mutates. */
    public synchronized Map<String, Object> audit() {
        throw new UnsupportedOperationException("audit is not implemented yet");
    }

    /** {repaired, skipped, actions} - plan on a copy, commit only when dryRun is false. */
    public synchronized Map<String, Object> repair(boolean dryRun) {
        throw new UnsupportedOperationException("repair is not implemented yet");
    }

    /** {accepted, reason, reservationId, sku, qty, committed}. */
    public synchronized Map<String, Object> reserve(Object rawSku, Object rawQty, Object rawKey) {
        throw new UnsupportedOperationException("reserve is not implemented yet");
    }

    /** {clock} - the injectable logical clock. Never read the wall clock. */
    public synchronized Map<String, Object> advanceClock(Object rawTicks) {
        throw new UnsupportedOperationException("advanceClock is not implemented yet");
    }

    /** {inventory, reservations, quarantined, counters} - sorted, exact. */
    public synchronized Map<String, Object> snapshot() {
        Map<String, Object> out = new LinkedHashMap<>();
        return out;
    }
}
