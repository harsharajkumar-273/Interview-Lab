const ISSUE_TYPES = [
  'double_booked',
  'ledger_mismatch',
  'orphaned_reservation',
  'duplicate_idempotency_key',
  'invalid_reservation',
];
const RELEASING = new Set([
  'drop_duplicate_reservation',
  'release_orphaned_reservation',
  'release_reservation',
]);
// The catalog the service is deployed with; loadState replaces it outright.
const BOOTSTRAP = [
  ['sku-chair', 10],
  ['sku-desk', 4],
];

const targetOf = (entry) =>
  'sku' in entry ? entry.sku : 'reservationId' in entry ? entry.reservationId : entry.index;
const compareTarget = (a, b) => {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  const left = String(a);
  const right = String(b);
  return left < right ? -1 : left > right ? 1 : 0;
};
const byTypeThenTarget = (a, b) =>
  a.type < b.type ? -1 : a.type > b.type ? 1 : compareTarget(targetOf(a), targetOf(b));

/**
 * Reference solution - reservation service with detect / repair / prevent (JavaScript).
 *
 * The reservation set is the source of truth and the ledger is a cache of it, so every
 * repair rewrites the ledger and never edits a reservation to match it. `repair` plans
 * against a copy of the state and commits only when `dryRun` is false, which makes "a
 * dry run mutates nothing" a structural property rather than a promise.
 */
export class ReservationService {
  constructor() {
    this.inventory = new Map(BOOTSTRAP.map(([sku, onHand]) => [sku, { onHand, reserved: 0 }]));
    this.reservations = [];
    this.quarantined = [];
    this.replay = new Map();
    this.clock = 1;
    this.accepted = 0;
    this.rejected = 0;
    this.replayedCount = 0;
    this.auto = 0;
  }

  // ---------------------------------------------------------------------- load
  loadState(reservations, inventory) {
    const parsed = parseInventory(inventory);
    if (!Array.isArray(reservations)) {
      throw new Error('reservations must be an array of reservation records');
    }
    const records = [];
    const quarantined = [];
    reservations.forEach((raw, index) => {
      const status = classify(raw);
      if (status === null) quarantined.push(index);
      else if (status !== 'released') records.push(status);
    });

    const clock = records.reduce((max, record) => Math.max(max, record.createdAt), 0) + 1;
    this.inventory = parsed;
    this.reservations = records;
    this.quarantined = quarantined;
    this.replay = new Map();
    this.accepted = 0;
    this.rejected = 0;
    this.replayedCount = 0;
    this.auto = 0;
    this.clock = Math.max(clock, 1);
    return { ok: true, reservations: records.length, inventory: parsed.size };
  }

  // -------------------------------------------------------------------- detect
  audit() {
    const issues = [];

    const counts = new Map();
    for (const record of this.reservations) counts.set(record.id, (counts.get(record.id) || 0) + 1);
    for (const [reservationId, count] of counts) {
      if (count > 1) issues.push({ type: 'duplicate_idempotency_key', reservationId, count });
    }

    for (const index of this.quarantined) issues.push({ type: 'invalid_reservation', index });

    for (const record of this.reservations) {
      if (!this.inventory.has(record.sku)) {
        issues.push({ type: 'orphaned_reservation', reservationId: record.id });
      }
    }

    for (const sku of [...this.inventory.keys()].sort()) {
      const committed = this.committed(sku, this.reservations);
      const entry = this.inventory.get(sku);
      if (entry.reserved !== committed) {
        issues.push({ type: 'ledger_mismatch', sku, recorded: entry.reserved, expected: committed });
      }
      if (committed > entry.onHand) {
        issues.push({ type: 'double_booked', sku, committed, onHand: entry.onHand });
      }
    }

    issues.sort(byTypeThenTarget);
    const summary = Object.fromEntries(ISSUE_TYPES.map((type) => [type, 0]));
    for (const issue of issues) summary[issue.type] += 1;
    return { issues, summary };
  }

  // -------------------------------------------------------------------- repair
  repair(dryRun) {
    const inventory = new Map([...this.inventory].map(([sku, entry]) => [sku, { ...entry }]));
    const records = this.reservations.slice();
    const actions = this.planRepair(inventory, records);

    const result = {
      repaired: dryRun ? 0 : actions.length,
      skipped: this.quarantined.length,
      actions: actions.slice().sort(byTypeThenTarget),
    };
    if (dryRun) return result;

    this.inventory = inventory;
    this.reservations = records;
    for (const action of actions) {
      // A released reservation is no longer a response this process can replay.
      if (RELEASING.has(action.type)) this.replay.delete(action.reservationId);
    }
    return result;
  }

  planRepair(inventory, records) {
    const actions = [];

    // 1. Duplicate idempotency keys: keep the first occurrence, drop the rest.
    const seen = new Set();
    const kept = [];
    for (const record of records) {
      if (seen.has(record.id)) {
        actions.push({ type: 'drop_duplicate_reservation', reservationId: record.id });
        continue;
      }
      seen.add(record.id);
      kept.push(record);
    }
    replaceAll(records, kept);

    // 2. Orphans point at a SKU that no longer exists: release them.
    const keptOrphans = [];
    for (const record of records) {
      if (!inventory.has(record.sku)) {
        actions.push({ type: 'release_orphaned_reservation', reservationId: record.id });
        continue;
      }
      keptOrphans.push(record);
    }
    replaceAll(records, keptOrphans);

    // 3. Oversell: release newest first until the SKU fits.
    for (const sku of [...inventory.keys()].sort()) {
      const onHand = inventory.get(sku).onHand;
      let committed = this.committed(sku, records);
      while (committed > onHand) {
        const victims = records.filter((record) => record.sku === sku);
        const victim = victims.reduce((worst, record) =>
          record.createdAt > worst.createdAt ||
          (record.createdAt === worst.createdAt && record.id > worst.id)
            ? record
            : worst,
        );
        records.splice(records.indexOf(victim), 1);
        committed -= victim.qty;
        actions.push({ type: 'release_reservation', reservationId: victim.id });
      }
    }

    // 4. Reconcile the ledger against the reservation set we just repaired.
    for (const sku of [...inventory.keys()].sort()) {
      const committed = this.committed(sku, records);
      const entry = inventory.get(sku);
      if (entry.reserved !== committed) {
        entry.reserved = committed;
        actions.push({ type: 'reconcile_ledger', sku });
      }
    }

    return actions;
  }

  // ------------------------------------------------------------------- reserve
  reserve(sku, qty, reservationId) {
    validateSku(sku);
    validateQty(qty);
    const key = reservationId === undefined || reservationId === null ? null : validateKey(reservationId);

    if (key !== null) {
      const cached = this.replay.get(key);
      if (cached !== undefined) {
        if (cached.sku !== sku || cached.qty !== qty) {
          throw new Error(`reservationId ${JSON.stringify(key)} was already used for a different request`);
        }
        this.replayedCount += 1;
        return { ...cached };
      }
      if (this.reservations.some((record) => record.id === key)) {
        throw new Error(`reservationId ${JSON.stringify(key)} already exists in the ledger`);
      }
    }

    const committed = this.committed(sku, this.reservations);
    if (!this.inventory.has(sku)) {
      this.rejected += 1;
      return rejection('unknown_sku', key, sku, qty, 0);
    }
    if (committed + qty > this.inventory.get(sku).onHand) {
      this.rejected += 1;
      return rejection('insufficient_inventory', key, sku, qty, committed);
    }

    const newId = key !== null ? key : this.nextId();
    this.reservations.push({ id: newId, sku, qty, createdAt: this.clock });
    this.clock += 1;
    this.inventory.get(sku).reserved += qty;
    this.accepted += 1;
    const response = { accepted: true, reason: 'reserved', reservationId: newId, sku, qty, committed: committed + qty };
    if (key !== null) this.replay.set(key, { ...response });
    return response;
  }

  // --------------------------------------------------------------------- clock
  advanceClock(ticks) {
    if (!Number.isInteger(ticks) || ticks < 0) {
      throw new Error(`ticks must be a non-negative integer, got ${JSON.stringify(ticks)}`);
    }
    this.clock += ticks;
    return { clock: this.clock };
  }

  // --------------------------------------------------------------------- state
  snapshot() {
    return {
      inventory: [...this.inventory.entries()]
        .sort((a, b) => compareTarget(a[0], b[0]))
        .map(([sku, entry]) => ({ sku, onHand: entry.onHand, reserved: entry.reserved })),
      reservations: this.reservations
        .slice()
        .sort((a, b) => compareTarget(a.id, b.id))
        .map((record) => ({ id: record.id, sku: record.sku, qty: record.qty, createdAt: record.createdAt })),
      quarantined: this.quarantined.slice(),
      counters: { accepted: this.accepted, rejected: this.rejected, replayed: this.replayedCount },
    };
  }

  // ------------------------------------------------------------------- helpers
  committed(sku, records) {
    return records.reduce((total, record) => (record.sku === sku ? total + record.qty : total), 0);
  }

  nextId() {
    for (;;) {
      this.auto += 1;
      const candidate = `auto-${this.auto}`;
      if (!this.reservations.some((record) => record.id === candidate)) return candidate;
    }
  }
}

function replaceAll(target, next) {
  target.length = 0;
  target.push(...next);
}

function rejection(reason, reservationId, sku, qty, committed) {
  return { accepted: false, reason, reservationId, sku, qty, committed };
}

function parseInventory(inventory) {
  if (inventory === null || typeof inventory !== 'object' || Array.isArray(inventory)) {
    throw new Error('inventory must be an object of sku -> {onHand, reserved}');
  }
  const parsed = new Map();
  for (const [sku, entry] of Object.entries(inventory)) {
    if (!sku || entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`inventory entry ${JSON.stringify(sku)} must be an object with onHand and reserved`);
    }
    for (const field of ['onHand', 'reserved']) {
      if (!Number.isInteger(entry[field]) || entry[field] < 0) {
        throw new Error(`inventory entry ${JSON.stringify(sku)} needs a non-negative integer ${field}`);
      }
    }
    parsed.set(sku, { onHand: entry.onHand, reserved: entry.reserved });
  }
  return parsed;
}

/** null (invalid) | 'released' | the confirmed record. */
function classify(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const { id, sku, qty, status, createdAt } = raw;
  if (typeof id !== 'string' || !id) return null;
  if (typeof sku !== 'string' || !sku) return null;
  if (!Number.isInteger(qty) || qty <= 0) return null;
  if (status !== 'confirmed' && status !== 'released') return null;
  if (!Number.isInteger(createdAt) || createdAt < 0) return null;
  if (status === 'released') return 'released';
  return { id, sku, qty, createdAt };
}

function validateSku(sku) {
  if (typeof sku !== 'string' || !sku) throw new Error(`sku must be a non-empty string, got ${JSON.stringify(sku)}`);
}

function validateQty(qty) {
  if (!Number.isInteger(qty) || qty < 1) throw new Error(`qty must be an integer >= 1, got ${JSON.stringify(qty)}`);
}

function validateKey(reservationId) {
  if (typeof reservationId !== 'string' || !reservationId) {
    throw new Error(`reservationId must be a non-empty string, got ${JSON.stringify(reservationId)}`);
  }
  return reservationId;
}
