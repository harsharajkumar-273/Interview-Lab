import { SlidingWindow } from './slidingWindow.mjs';

let series = new SlidingWindow();

export function dispatch(op, args) {
  switch (op) {
    case '_reset':
      series = new SlidingWindow();
      return { ok: true };

    case 'init':
      return series.init(args.values);

    case 'max_window':
      return series.maxWindow(args.size);

    case 'max_at':
      return series.maxAt(args.index, args.size);

    case '_state':
      return series.state();

    default:
      throw new Error(`unknown op: ${op}`);
  }
}
