# Inventory reservations

Two checkout workers read the same stock snapshot. Operations reports oversold units and holds that disappear after a retry. Reproduce the interleaving before editing.

## Public contract

Each batch contains commands in arrival order for one SKU. A hold [id, units, observedVersion] commits only at the current version. Process a previously accepted id as replay before checking version. Reject stale snapshots, invalid quantities and insufficient stock without changing state. Each successful hold increments version once. Release [id] restores the original units once and increments the version. IDs remain reserved after release.

## Local development

The CommonJS entry point is src/index.js. Each request receives a fresh
fixture. Return a JSON value synchronously. Use relative imports only.
Run `test` in the lab terminal, or `test 2` for the second scenario.
The public fixtures are in tests/public.json. Add independent checks to
tests/regression.json using the same name, input and expected fields.
Keep the public interface and existing tests intact.
