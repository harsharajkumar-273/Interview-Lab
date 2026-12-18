# Catalog search

Search results change when customers paginate. The browse team also sees duplicate cards and incorrect totals in category views.

## Public contract

Each request contains products [id, category, cents, active] and a query. Return active items, optionally filtered by category. Sort by ascending price then ascending ID. Pages start at 1. Total counts matching products before pagination. Return only ids and total.

## Local development

The CommonJS entry point is src/index.js. Each request receives a fresh
fixture. Return a JSON value synchronously. Use relative imports only.
Run `test` in the lab terminal, or `test 2` for the second scenario.
The public fixtures are in tests/public.json. Add independent checks to
tests/regression.json using the same name, input and expected fields.
Keep the public interface and existing tests intact.
