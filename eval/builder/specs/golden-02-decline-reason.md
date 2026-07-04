# Decline reason

Tier: risky (touches the state machine's decline transition)

## Goal

When a customer declines a quote, the salesperson records why (price, timing,
bought elsewhere, other) so the dealership learns from lost quotes.

## Acceptance criteria

1. Declining a quote requires choosing a reason from a fixed list.
2. The reason is stored with the quote and shown on the detail page once declined.
3. Accepting still requires no reason.
4. The decline transition itself is unchanged: only an effectively-`sent`
   quote can be declined (an expired one cannot, ADR-0007).

## Out of scope

Free-text reasons, analytics dashboards.

## Invariants touched

State machine (decline transition gains a required input — forward-only shape
must not change).
