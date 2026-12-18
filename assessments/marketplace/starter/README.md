# Marketplace storefront

The seller service shipped API v2. The product page now shows incorrect prices, unavailable listings and stale product cards after switching stores. Trace the response through both layers.

## Public contract

Requests contain a listings fixture [store, id, priceCents, stock, reserved] and a sequence of page visits [store, id]. GET /v2/listings returns unit_price_cents and available_units (unreserved stock, minimum zero). Return both the wire response and the rendered card for each visit. Prices are USD with two decimals. Cache by store and listing ID. Missing items return status 404 and null card.

## Local development

The CommonJS entry point is src/index.js. Each request receives a fresh
fixture. Return a JSON value synchronously. Use relative imports only.
Run `test` in the lab terminal, or `test 2` for the second scenario.
The public fixtures are in tests/public.json. Add independent checks to
tests/regression.json using the same name, input and expected fields.
Keep the public interface and existing tests intact.

## Reproduction

Open the Storefront preview in the workspace. Navigate between sellers
without restarting the session. Compare the last network response with
the rendered card. The scenarios use an in-process HTTP request adapter.
See docs/rollout.md for the incident sequence.
