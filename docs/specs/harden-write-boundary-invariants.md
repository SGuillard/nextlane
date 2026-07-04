# Harden write-boundary invariants (issue #3 B + C)

## Goal
Every Quote mutation enforces the lifecycle at the **write**, not just at a
stale pre-check. Today each action reads the Quote, checks it, then writes —
a concurrent transition in that gap can (a) accept/decline a Quote that expired
between check and write, or (b) edit a Quote that another request just sent.
After this change the guard rides the write itself: an illegal concurrent
transition yields no rows changed and a user-facing rejection, so a `sent`,
`accepted`, `declined`, or `expired` Quote can never be mutated. Item A of #3
(the doubled tripwire log prefix) already shipped in PR #10; this is B + C.

## Acceptance criteria
1. `decideQuote` captures `now` once and bounds its `updateMany` where-clause
   with `status: "sent"` **and** `expiresAt: { gte: now }`; a Quote that crosses
   `expiresAt` between the pre-check and the write matches zero rows and is
   rejected (no transition). `gte` mirrors `effectiveStatus`, which marks a Quote
   expired only when `now > expiresAt` (strictly) — so a Quote exactly at its
   `expiresAt` stays decidable in both the read and the write. *(B — TOCTOU expiry)*
2. `addLineItem` re-reads `status` inside its existing `FOR UPDATE` transaction
   and aborts with a user-facing rejection if the Quote is no longer `draft`;
   no Line item is created. *(C)*
3. `removeLineItem` re-reads `status` inside its existing `FOR UPDATE`
   transaction and surfaces a user-facing rejection if the Quote is no longer
   `draft`; nothing is deleted. *(C)*
4. `setDiscount` writes via `updateMany` conditioned on `status: "draft"`;
   a non-draft Quote matches zero rows and is rejected, leaving the Discount
   unchanged. *(C)*
5. `setTradeIn` performs its upsert inside a `FOR UPDATE` transaction that
   re-reads `status` and rejects a non-draft Quote before writing the Trade-in.
   *(C)*
6. `removeTradeIn` deletes inside a `FOR UPDATE` transaction that re-reads
   `status` and rejects a non-draft Quote; a draft with no Trade-in stays a
   no-op success (not a false rejection). *(C)*

## Out of scope
- Item A (already shipped, PR #10).
- Real multi-transaction concurrency **integration** tests against a live
  Postgres — the `verify` gate is DB-free (ADR-0002). Criteria are verified by
  behavioral unit tests over the actions with a mocked Prisma client (the
  atomic where-clause / in-lock re-check and the zero-rows→reject branch),
  mirroring how `sendQuote`/`decideQuote`'s existing conditional updates are
  themselves relied on without a DB in the loop.
- Any change to how expiry is derived on read (ADR-0007 unchanged) or to the
  Total/Money invariants.

## Invariants touched
State machine — forward-only, no edits after `draft`, and (ADR-0007) expiry
derived on read. **No invariant changes; two are hardened at the write
boundary.** The `expiresAt: { gte: now }` bound is *not* a stored expiry flip:
the `status` column stays `sent`, expiry stays derived — the bound only refuses
a transition on an already-expired row atomically. `total = Σ lines − discount
− trade-in` and Money remain untouched.
