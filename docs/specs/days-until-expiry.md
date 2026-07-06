# Days until expiry

## Goal

On a Quote that is still `sent` (not yet expired, accepted, or declined), the
user sees how many whole days remain before its expiry date — a countdown
derived on read from `expiresAt`, never stored (ADR-0007). This complements the
existing "valid until <date>" line so the user reads urgency at a glance.

## Acceptance criteria

1. `daysUntilExpiry(expiresAt, now)` returns the number of whole 24-hour days
   remaining: `floor((expiresAt − now) / 24h)`. E.g. 2d1h remaining → 2, exactly
   24h → 1, 23h → 0.
2. `daysUntilExpiry` returns 0 (never negative) when `now` is at or past
   `expiresAt`.
3. A `sent` Quote whose effective status is still `sent` and has more than one
   whole day left shows "N days left" next to its expiry date.
4. A `sent` Quote with exactly one whole day left shows "1 day left" (singular).
5. A `sent` Quote with less than 24 hours left (0 whole days) shows "expires
   today", not "0 days left".
6. A Quote whose effective status is `expired` shows the existing "expired"
   wording and no countdown.
7. A Quote with no `expiresAt` (draft) or a terminal decision (accepted,
   declined) shows no countdown.

## Out of scope

- Surfacing the countdown on the quotes **list** page — detail page only.
- Any notification, email, or reminder as expiry approaches.
- Recording expiry back to the row (ADR-0007 keeps it derived).
- Configurable validity window (stays `DEFAULT_VALIDITY_DAYS`).

## Invariants touched

None. Pure read-time derivation; lifecycle, Money, and Total untouched. Consistent
with ADR-0007 (expiry derived on read).
