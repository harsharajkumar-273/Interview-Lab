# Merchant settlements

Finance reports that payout previews, seller statements and bank transfers disagree after multi-refund orders went live. Reconcile the batch from the browser to the ledger.

## Public contract

GET /api/settlements/{merchant} returns all sale lines for one merchant. Gross cents belong to the sale once, regardless of refund count. Sum only POSTED refunds, then charge 250 basis points on the remaining cents rounded half-up per sale. Only CAPTURED sales are payable. Exclude PENDING and PAID sales from availableCents.

POST the same route with a unique reference. Lock the merchant, pay all captured sales exactly once and return the refreshed statement. The receipt and line updates must commit together. An existing reference for the same merchant is a replay. No payable sales means 409.

Reproduce with the Northstar statement, then switch to Juniper without refreshing. Compare the release button, total and recorded transfer. Both merchants have three lines. The browser must derive its button label from the current statement.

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
