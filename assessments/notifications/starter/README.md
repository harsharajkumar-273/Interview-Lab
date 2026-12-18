# Notification worker

An outage produced repeated notifications. Failed deliveries stopped retrying, and some customers never received receipts on their second channel.

## Public contract

Requests [messageId, channel, outcomes] use ordered HTTP statuses for consecutive attempts. Deduplicate successful deliveries by message and channel. Retry 429 and 5xx only, at most three total attempts. Stop on success, permanent failure or exhausted outcomes. Record attempts per request. Failed jobs may be queued again.

## Local development

The CommonJS entry point is src/index.js. Each request receives a fresh
fixture. Return a JSON value synchronously. Use relative imports only.
Run `test` in the lab terminal, or `test 2` for the second scenario.
The public fixtures are in tests/public.json. Add independent checks to
tests/regression.json using the same name, input and expected fields.
Keep the public interface and existing tests intact.
