import { LruCache } from './lruCache.mjs';

let cache = new LruCache();

export function dispatch(op, args) {
  switch (op) {
    case '_reset':
      cache = new LruCache();
      return { ok: true };

    case 'configure':
      return cache.configure(args.capacity);

    case 'put':
      return cache.put(args.key, args.value ?? null);

    case 'get':
      return cache.get(args.key);

    case 'delete':
      return cache.delete(args.key);

    case '_state':
      return cache.state();

    default:
      throw new Error(`unknown op: ${op}`);
  }
}
