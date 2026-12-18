# Shopping cart

Mobile users report that repeated adds overwrite items. Cart receipts and inventory holds also disagree after quantity edits.

## Public contract

Replay requests [method, sku, quantity]. ADD increments, SET replaces, SET zero removes. Reject unknown SKUs, invalid methods, negative or fractional quantities, ADD zero, and totals above 10 per SKU. Rejected requests never mutate state. Return accepted flags, quantities and total cents.

## Local development

The CommonJS entry point is src/index.js. Each request receives a fresh
fixture. Return a JSON value synchronously. Use relative imports only.
Run `test` in the lab terminal, or `test 2` for the second scenario.
The public fixtures are in tests/public.json. Add independent checks to
tests/regression.json using the same name, input and expected fields.
Keep the public interface and existing tests intact.
