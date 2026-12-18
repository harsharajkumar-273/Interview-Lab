# Workshop waitlist

After a group booking launch, seats sometimes vanish on cancellation. The live roster disagrees with occupancy and priority customers are skipped. Support needs a reproducible fix with audit evidence.

## Public contract

GET /api/workshops/{code} returns capacity, confirmed seats, waitlist and a complete roster. Only CONFIRMED bookings occupy a seat. POST {bookingId} to cancel one booking in this workshop. Cancellations are idempotent. When a confirmed seat is released, promote exactly one waiting customer by descending priority, then earliest queuedAt, then id. A waitlist withdrawal never frees a seat. Both changes and their audit records must commit together.

GET /api/bookings/{id} returns the current status. In the UI cancel a confirmed customer and inspect the roster before refreshing. The browser must use the new snapshot immediately, including the promoted name, and keep cancelled entries visible for support.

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
