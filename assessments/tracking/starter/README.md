# Delivery tracking

Carrier webhooks arrive late or in bursts. Customers see delivered parcels in transit again and occasionally lose a delivery update.

## Public contract

Process [trackingId, timestamp, status] in arrival order. Accept only known states, strictly newer timestamps and nondecreasing progress. Delivered and returned are terminal. Ignore invalid events without advancing time. A parcel may start in any known state. Return accepted event count and latest state per id, sorted by id.

## Local development

The CommonJS entry point is src/index.js. Each request receives a fresh
fixture. Return a JSON value synchronously. Use relative imports only.
Run `test` in the lab terminal, or `test 2` for the second scenario.
The public fixtures are in tests/public.json. Add independent checks to
tests/regression.json using the same name, input and expected fields.
Keep the public interface and existing tests intact.
