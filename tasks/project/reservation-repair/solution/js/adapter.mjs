import { ReservationService } from './reservationService.mjs';

let service = new ReservationService();

export function dispatch(op, args) {
  switch (op) {
    case '_reset':
      service = new ReservationService();
      return { ok: true };

    case 'load_state':
      return service.loadState(args.reservations, args.inventory);

    case 'audit_state':
      return service.audit();

    case 'repair':
      return service.repair(args.dryRun === true);

    case 'reserve':
      return service.reserve(args.sku, args.qty, args.reservationId);

    case 'advance_clock':
      return service.advanceClock(args.ticks);

    case '_state':
      return service.snapshot();

    default:
      throw new Error(`unknown op: ${op}`);
  }
}
