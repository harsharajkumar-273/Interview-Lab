# Room scheduler

Office coordinators are getting double bookings, rejected back-to-back sessions and confusing start times after the new calendar rollout.

## Public contract

One business day, office-local time. GET /api/rooms returns the schedule summary. GET /api/rooms/{id}/bookings returns confirmed intervals sorted by start time. POST a 24-hour start such as "10:30" and minutes (15, 30 or 60). Start and end must fit 08:00–18:00 and align to 15 minutes. Intervals are half-open. Shared boundaries are allowed. Reject any overlap in the same room with 409. Store times as integer minutes since midnight and display the start as h:mm AM/PM.

Orchid already has 10:00–10:30. Try booking 10:15, 10:30 and a noon meeting. Verify that adjacent sessions remain distinct.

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
