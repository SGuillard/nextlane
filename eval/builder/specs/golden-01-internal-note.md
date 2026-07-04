# Internal note on a quote

Tier: standard (additive schema change, no invariant touched)

## Goal

A salesperson can keep a private note on a quote (context from calls, next
steps). The note is internal — dealership staff only, never shown to the
customer, never part of the priced offer.

## Acceptance criteria

1. A quote has an optional internal note, editable while the quote is draft.
2. The note is not a line item and does not change the total.
3. The note is visible on the quote detail page to signed-in staff.
4. Editing the note on a non-draft quote is rejected.

## Out of scope

Note history, mentions, customer-visible comments.

## Invariants touched

None — the gate must prove the total and lifecycle are untouched.
