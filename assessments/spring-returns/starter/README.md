# Returns desk

Finance has put automatic refunds on hold. The new returns console sometimes refunds the wrong amount, shows another order’s history or displays a rounded balance.

## Public contract

GET /api/orders lists order lines. GET /api/returns/{id} returns only that line’s receipts, oldest first. POST to the same path with units and requestId. Refund the net unit price (unitCents minus discountCents) times units. Replaying the same request returns the original receipt without consuming units. Reject changed payloads or excessive quantities with 409. Display cents as US dollars with two fractional digits.

Try returning two canvas bags. Then open the travel mug history. Confirm a refund for $31.90 in the ledger and no change on the mug.

## Local development

Java 17, Spring Boot, Spring JDBC and H2. Launch the app from the lab to use
a private file database. Rebuild after editing sources. Reset data to restore
the seed rows. Also runnable from a clean checkout with mvn spring-boot:run.
The frontend is served from src/main/resources/static.

Use the Tests pane for isolated HTTP scenarios and display checks. Tests start
from the same SQL fixtures and do not modify the preview database. Expected
objects match only the named fields. Arrays match in order and length.
Each request uses GET unless a body is provided, in which case it uses POST.
For a view test, display.js receives the fixture directly. Add checks to
tests/regression.json in the format used by tests/public.json.

Run `mvn test` for the public API contracts via JUnit and MockMvc. Two of the four API tests initially fail by design. The lab also runs the frontend display checks and private scenarios.
