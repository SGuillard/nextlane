# Days until expiry

## Goal
On a **sent** Quote, the salesperson can see at a glance how much validity is
left before it expires — a countdown derived from `expiresAt`, not a stored
column. Follows ADR-0007: the number is computed on read from the clock, so it
stays correct as time passes with no background job.

## Acceptance criteria
1. `daysUntilExpiry(expiresAt, now)` returns days remaining rounded **up**
   (`ceil`): `now` = `expiresAt` − 1.4 days → `2`; exactly at `expiresAt` → `0`;
   a full 14 days out → `14`. Pure and total (past `expiresAt` → negative), it
   does no status gating itself.
2. A Quote whose effective status is `sent` shows the countdown as
   **"N days left"**, with the singular **"1 day left"** when `N === 1`.
3. A Quote whose effective status is `expired` shows no countdown (the existing
   "expired" copy stands).
4. A Quote in `draft`, `accepted`, or `declined` shows no countdown.
5. The countdown appears on both the quote list page and the quote detail page.

## Out of scope
- No change to `expiresAt`, `DEFAULT_VALIDITY_DAYS`, or when expiry is computed.
- No new stored column; nothing persisted (ADR-0007).
- No warning styling / colour thresholds unless the grill pulls it in.
- No change to the expiry transition guard or `effectiveStatus`.

## Invariants touched
none — read-only derived display, consistent with expiry-derived-on-read
(ADR-0007). Money, Total, and the lifecycle state machine are untouched.
