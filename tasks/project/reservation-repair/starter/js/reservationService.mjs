/**
 * Reservation service - YOUR IMPLEMENTATION GOES HERE.
 *
 * Read spec.md for the full contract. `adapter.mjs` talks to this class; you may
 * restructure it (add files, split modules) as long as `dispatch` keeps working.
 *
 * Design questions worth answering before you write code (and out loud):
 *   1. Which of the two structures is the source of truth, and which is a cache?
 *   2. What is the complete list of inconsistency classes, and what identifies each
 *      one in a stable, assertable way?
 *   3. How do you make "a dry run mutates nothing" true by construction?
 *   4. In what order must the repairs run so a second pass finds nothing to do?
 *   5. Where does the lock go so the capacity check and the append are atomic?
 */
export class ReservationService {
  constructor() {
    // The catalog the service is deployed with; loadState replaces it outright.
    this.inventory = new Map([
      ['sku-chair', { onHand: 10, reserved: 0 }],
      ['sku-desk', { onHand: 4, reserved: 0 }],
    ]);
    this.reservations = []; // hint: { id, sku, qty, createdAt }
    this.quarantined = []; // hint: original indexes of invalid records
    this.replay = new Map();
    this.clock = 1;
    this.accepted = 0;
    this.rejected = 0;
    this.replayedCount = 0;
  }

  /** Replace the catalog and the reservation set; quarantine broken records. */
  loadState(reservations, inventory) {
    throw new Error('loadState is not implemented yet');
  }

  /** {issues, summary} - never mutates. */
  audit() {
    throw new Error('audit is not implemented yet');
  }

  /** {repaired, skipped, actions} - plan on a copy, commit only when dryRun is false. */
  repair(dryRun) {
    throw new Error('repair is not implemented yet');
  }

  /** {accepted, reason, reservationId, sku, qty, committed}. */
  reserve(sku, qty, reservationId) {
    throw new Error('reserve is not implemented yet');
  }

  /** {clock} - the injectable logical clock. Never read the wall clock. */
  advanceClock(ticks) {
    throw new Error('advanceClock is not implemented yet');
  }

  /** {inventory, reservations, quarantined, counters} - sorted, exact. */
  snapshot() {
    throw new Error('snapshot is not implemented yet');
  }
}
