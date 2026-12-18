import { DedupPipeline } from './dedupPipeline.mjs';

let pipeline = new DedupPipeline();

export function dispatch(op, args) {
  switch (op) {
    case '_reset':
      pipeline = new DedupPipeline();
      return { ok: true };

    case 'set_hash':
      return pipeline.setHash(args.strategy);

    case 'ingest':
      return pipeline.ingest(args.id, args.content);

    case 'ingest_batch':
      return pipeline.ingestBatch(args.items);

    case 'lookup':
      return pipeline.lookup(args.id ?? null);

    case 'stats':
      return pipeline.stats();

    case '_audit':
      return pipeline.audit();

    default:
      throw new Error(`unknown op: ${op}`);
  }
}
