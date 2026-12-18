# Warehouse transfers

Nightly reconciliation found missing stock after rejected multi-line transfers. Inventory occasionally exceeds the receiving bin capacity.

## Public contract

Each request provides bins with [units, capacity] and an atomic batch of [source, destination, units]. Validate against the running balances. Reject unknown bins, self moves, nonpositive or fractional units, overdrafts and capacity overflow. If any line fails return the original balances with committed false. A full bin is allowed.

## Local development

The CommonJS entry point is src/index.js. Each request receives a fresh
fixture. Return a JSON value synchronously. Use relative imports only.
Run `test` in the lab terminal, or `test 2` for the second scenario.
The public fixtures are in tests/public.json. Add independent checks to
tests/regression.json using the same name, input and expected fields.
Keep the public interface and existing tests intact.
