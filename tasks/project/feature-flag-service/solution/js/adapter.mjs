import { FeatureFlagService } from './featureFlagService.mjs';

let service = new FeatureFlagService();

export function dispatch(op, args) {
  switch (op) {
    case '_reset':
      service = new FeatureFlagService();
      return { ok: true };

    case 'create_flag':
      service.createFlag(args.key, args.rolloutPercent ?? 0, args.rules ?? []);
      return { ok: true };

    case 'update_rollout':
      service.updateRollout(args.key, args.rolloutPercent);
      return { ok: true };

    case 'assign':
      return service.assign(args.userId, args.flagKey, args.attributes ?? {});

    case '_audit':
      return service.audit();

    default:
      throw new Error(`unknown op: ${op}`);
  }
}
