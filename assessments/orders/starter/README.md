# Order intake

The payments team found duplicate charges after network retries. Some merchants also see orders from a different storefront. Repair the request pipeline.

## Public contract

Receive an array of [shop, requestKey, orderId, cents]. Cache successful receipts by shop and requestKey. A retry with the same order and cents returns the same receipt, including the charge ID. Changed payloads return conflict. Invalid amounts return invalid without consuming a key or allocating a charge. Amounts must be positive integer cents. Shop names and keys may contain punctuation.

## Local development

The CommonJS entry point is src/index.js. Each request receives a fresh
fixture. Return a JSON value synchronously. Use relative imports only.
Run `test` in the lab terminal, or `test 2` for the second scenario.
The public fixtures are in tests/public.json. Add independent checks to
tests/regression.json using the same name, input and expected fields.
Keep the public interface and existing tests intact.
