# Quote slice MVP

Tier: risky (establishes the money and lifecycle invariants everything else
builds on)

The founding spec — the slice the rails were built around. Later features are
specified the same way and land through `/implement-change`.

## Goal

A salesperson signs in, assembles a priced offer (a **Quote**) for one
**Customer** to buy one **Vehicle**, sends it, and records the customer's
decision. The whole lifecycle from CONTEXT.md is operable end to end.

## Acceptance criteria

1. Only signed-in staff can reach any quote page; everyone else lands on
   `/login` (email/password, seeded demo user — ADR-0001).
2. Creating a quote picks a customer and a vehicle and starts a `draft` with
   the vehicle as its first line item.
3. While `draft`: line items can be added/removed, a discount set, and zero or
   one trade-in attached. Nothing is editable after `draft`.
4. The total shown anywhere is `Σ line items − discount − trade-in credit`,
   derived at read time, in integer euro cents.
5. Sending a draft sets `sentAt` and `expiresAt = sentAt + 14 days` and makes
   the quote read-only.
6. An effectively-`sent` quote can be accepted or declined; both are terminal.
7. A `sent` quote past `expiresAt` presents as `expired` and can no longer be
   decided — even though the stored column still says `sent` (ADR-0007).
8. A stored quote violating the invariants trips the runtime tripwire, which
   opens a `triage`-labelled GitHub issue when configured (ADR-0004).

## Out of scope (deliberate)

- Customer/vehicle management UI — seeded data only.
- Multi-tenancy (ADR-0003), OAuth (ADR-0001), quote PDF/email delivery,
  concurrent-edit protection (single dealership, accepted simplification).

## Invariants touched

All three — this spec *defines* them: money in integer euro cents, derived
total, forward-only lifecycle with derived expiry.

## Test mapping

Criteria 2–7 → `src/domain/money.test.ts` + `src/domain/quote.test.ts`
(invariant layer), plus the live flow verified against the running app.
Criterion 1 → middleware + `requireSession` on every page/action.
Criterion 8 → `checkQuoteIntegrity` tests + `src/lib/tripwire.ts`.
