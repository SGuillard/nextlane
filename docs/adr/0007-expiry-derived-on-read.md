# Quote expiry is derived on read, not flipped by a job

`expiresAt` is set when a quote is sent. `Expired` is a *derived* state: a
`sent` quote past its `expiresAt` is presented and treated as expired — accept
and decline are blocked — without any background job rewriting the row. One
helper (e.g. `effectiveStatus(quote)`) is the single place this rule lives, and
all reads and transition guards go through it.

## Considered options

- **Cron flips `sent` → `expired` (rejected).** A scheduled job adds machinery
  (Vercel cron, idempotency, monitoring) that a single dealership's volume
  doesn't justify (ADR-0003), and between job runs the stored status lies —
  exactly the window where a customer could accept an expired quote.
- **Derive at read time (chosen).** The status can never be stale, there is
  nothing to schedule or monitor, and the state machine stays forward-only:
  expiry is a fact about the clock, not a mutation.

## Consequences

- The stored `status` column can still read `sent` for an expired quote.
  Anything consuming status — lists, reports, invariant tripwires (ADR-0004),
  transition guards — must use the derived helper, never compare the raw
  column. The domain reviewer flags raw `status === 'sent'` checks.
- If a later feature needs expiry to be *recorded* (e.g. notifications on
  expiry), write-back can be added opportunistically on read without changing
  the model. Not built now.
