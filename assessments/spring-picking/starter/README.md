# Picking console

Two handheld scanners can claim stock from the same snapshot. Workers cannot finish an exact-size pick, and the dispatch screen highlights bins that still have stock.

## Public contract

GET /api/bins lists bins and the version last read by the scanner. POST /api/bins/{code}/picks accepts units and version. The database must atomically subtract units and advance version once only if the version matches and units are available. Picking the entire balance is valid. A stale or oversized pick returns 409 without an audit entry. Nonpositive quantities return 400. GET the same path for pick history. The frontend badge reports Empty at zero, Low at or below reorderPoint, otherwise Ready.

Try two tabs on bin A14, then submit from a stale tab. Compare on_hand, version and pick_log. Try picking all three headsets in B22.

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
