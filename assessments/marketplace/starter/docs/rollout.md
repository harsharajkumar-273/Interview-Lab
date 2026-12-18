# Listing API v2 rollout

At 09:00 UTC, web moved from a per-store session to a single-page storefront.
At 09:20 UTC, the availability badge started reading from v2.

Support escalation MKT-307
- A customer navigates from store A to store B. Both sell listing 1.
- The second page sometimes has the wrong price. A hard reload clears it.
- Check both the store in the wire response and the price on the card.

Support escalation MKT-310
- A seller reserves all remaining units. The purchase button is still enabled.
- Mobile also sees this behavior. The upstream inventory snapshot is accurate.

Finance escalation MKT-316
- A unit priced at 199 cents appears with a different amount on the page.
- The wire payload is correct. Do not change the API field type.
