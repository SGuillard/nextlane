---
name: spec-change
description: Produce the grilled spec doc for a change and keep the documentation honest — draft docs/specs/<feature>.md, grill the human on the uncertain deltas via grill-with-docs, and update CONTEXT.md or write an ADR when a decision qualifies. Called by implement-change for standard/risky tiers; also runs standalone for doc/ADR-only work. Use as /spec-change <requirement> [tier].
metadata:
  version: '1.0.0'
  category: workflow
---

# Spec Change

Turns a requirement into an **approved spec doc** plus honest documentation.
The front half of `implement-change`, extracted so it can also run standalone
(a decision worth an ADR, a glossary sharpening, a spec written ahead of
implementation). It produces the contract; it writes **no application code**.

## Input

- The requirement, in the user's words.
- The tier (`standard` | `risky`), decided by the caller. `implement-change`
  owns tiering; when run standalone, ask the user which tier applies (trivial
  tier never reaches this skill — its mini-spec lives in the PR body).

## 1. Draft the spec doc (the contract)

Draft `docs/specs/<kebab-feature>.md` (create the directory on first use):

```markdown
# <Feature name>

## Goal
One paragraph: what the user can do afterwards, in CONTEXT.md language.

## Acceptance criteria
1. <testable statement>   ← each becomes exactly one test name
2. ...

## Out of scope
Explicit non-goals.

## Invariants touched
total = Σ line items − discount − trade-in credit | state machine | none
```

Write it in the canonical language: every term checked against `CONTEXT.md`,
every assumption checked against `docs/adr/` before asking the human anything.

## 2. Grill the uncertain deltas (`grill-with-docs`)

Run the `grill-with-docs` engine on the draft — but only on what the codebase
and the ADRs don't already answer:

- **Standard tier**: grill the uncertain deltas only.
- **Risky tier**: full session — challenge the plan against the domain model,
  stress-test with concrete scenarios, cross-reference the code.

`grill-with-docs` is the interrogation engine and stays unchanged; this skill
is the pipeline stage that feeds it and captures its output.

## 3. Update the documentation inline

As decisions crystallise during the grill (this is `grill-with-docs`' own
protocol):

- New or sharpened term → update `CONTEXT.md` in the same change.
- A decision that is hard to reverse, surprising without context, and a real
  trade-off → write an ADR in `docs/adr/` (all three criteria, or skip it).

## 4. Output — the human gate

The result is the **approved spec**: the human has answered the grill and the
doc reflects those answers. Report the spec path and any CONTEXT.md/ADR edits.
Approval of the spec is the autonomy gate (ADR-0002/ADR-0004): after it,
`implement-change` runs tests → implement → gate → review without
hand-holding.

## Boundaries

- No application code, no schema edits, no tests — that's `implement-change`.
- Docs it may touch: `docs/specs/`, `CONTEXT.md`, `docs/adr/`.
- Never weaken an invariant to make a spec fit — an invariant conflict is a
  domain decision to raise, not to spec around.
