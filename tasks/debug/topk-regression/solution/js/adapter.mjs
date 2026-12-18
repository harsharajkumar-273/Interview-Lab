import { TopKStream } from './topKStream.mjs';

let stream = new TopKStream();

export function dispatch(op, args) {
  switch (op) {
    case '_reset':
      stream = new TopKStream();
      return { ok: true };

    case 'push':
      return stream.push(args.item, args.count);

    case 'top':
      return stream.top(args.k);

    case '_state':
      return stream.state();

    default:
      throw new Error(`unknown op: ${op}`);
  }
}
