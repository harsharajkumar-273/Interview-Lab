# Subscription billing

Monthly renewals drift after February. The support team also found a one-day access discrepancy on cancellation and incorrect proration credits.

## Public contract

All dates are UTC calendar dates in YYYY-MM-DD format. Advance by one month, preserving the original anchor day when possible and clamping to the target month end. Access is active from start inclusive to the earlier of cancellation or renewal exclusive. Refund unused calendar days from cancellation up to renewal. Round cents once to nearest integer, clamp to [0, fee]. No cancellation means no refund.

## Local development

The CommonJS entry point is src/index.js. Each request receives a fresh
fixture. Return a JSON value synchronously. Use relative imports only.
Run `test` in the lab terminal, or `test 2` for the second scenario.
The public fixtures are in tests/public.json. Add independent checks to
tests/regression.json using the same name, input and expected fields.
Keep the public interface and existing tests intact.
