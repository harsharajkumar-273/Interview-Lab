# Carrier dispatch

The station board shows late scans as current, drivers occasionally overwrite newer handoffs, and dispatchers report that filtering the board can update a different package.

## Public contract

GET /api/parcels returns the board sorted by tracking code. GET /api/parcels/{code} returns one snapshot. The current scan is the greatest event minute since midnight, with the largest scan id breaking ties. Late-arriving events retain their original event times.

POST /api/parcels/{code} with version, minute and status. Reject stale versions and older timestamps with 409. Accept same-minute corrections. Only an IN_TRANSIT item can move to OUT_FOR_DELIVERY. Only OUT_FOR_DELIVERY can move to DELIVERED. Delivery is terminal. Commit event and revision together.

Filter by depot, select a package and record the next scan. The selected tracking code must survive filtering and reordering. The package revision must come from the selected row. Replay two tabs with different versions to check handoff conflicts.

## Local development

In Interview Lab use Launch app, inspect the browser request log and compare
the Database tab with the UI. Rebuild after editing code. Reset data restores
the seed records. Tests always run against fresh PostgreSQL fixtures.

Standalone development requires Java 17, Maven, Node and an empty PostgreSQL
database owned by a dedicated development user. Set SPRING_DATASOURCE_URL,
SPRING_DATASOURCE_USERNAME and SPRING_DATASOURCE_PASSWORD, then run npm install,
npm run build and mvn spring-boot:run. Never point these SQL scripts at shared data.

Public cases are in tests/public.json. HTTP steps with a body are POSTs.
The browser steps target data-testid attributes. The read array captures
rendered text after the interactions. Optional requests run after the UI
steps against the same database. Add independent checks to tests/regression.json.
