# Checkout pricing

Support flagged incorrect receipts after the promotion engine rollout. Finance sees mismatched totals between the quote endpoint and settlement.

## Public contract

POST /quote accepts nonnegative integer prices in cents, positive quantities and a tax rate in basis points. SAVE10 gives 10% off the full merchandise subtotal. Round each discount and tax once to the nearest cent, half up. Tax applies to discounted merchandise only. Shipping costs 499 cents unless the discounted amount reaches 5,000 cents or the customer is a member. Unknown coupon codes receive no discount.

## Local development

The CommonJS entry point is src/index.js. Each request receives a fresh
fixture. Return a JSON value synchronously. Use relative imports only.
Run `test` in the lab terminal, or `test 2` for the second scenario.
The public fixtures are in tests/public.json. Add independent checks to
tests/regression.json using the same name, input and expected fields.
Keep the public interface and existing tests intact.
