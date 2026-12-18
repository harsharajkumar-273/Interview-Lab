import { RateLimiter } from './rateLimiter.mjs';

let limiter = new RateLimiter();

export function dispatch(op, args) {
  switch (op) {
    case '_reset':
      limiter = new RateLimiter();
      return { ok: true };

    case 'configure':
      return limiter.configure(args.key, args.capacity, args.refillPerSecond);

    case 'acquire':
      return limiter.acquire(args.key, args.tokens ?? 1);

    case 'advance_clock':
      return limiter.advanceClock(args.ms);

    case '_state':
      return limiter.state(args.key ?? null);

    case '_audit':
      return limiter.audit();

    default:
      throw new Error(`unknown op: ${op}`);
  }
}
