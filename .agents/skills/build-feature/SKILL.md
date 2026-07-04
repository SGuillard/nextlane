---
name: build-feature
description: Implement a feature end to end from a requirement — tier the ceremony by risk, produce a grilled spec doc, derive tests first, implement through the gate and domain-review, then hand off to ship-change. The primary day-2 agent (ADR-0002). Use as /build-feature <requirement>.
metadata:
  version: '1.0.0'
  category: workflow
---

# Build Feature

Turns a requirement into a verified, reviewed change ready for `ship-change`.
The flow is spec-doc-driven (ADR-0002): the spec is the contract, its
acceptance criteria map 1:1 to test names, and nothing ships that didn't pass
the gate.

## 1. Tier the ceremony (ADR-0002)

Judge the blast radius of the requirement first, then scale the process:

| Tier | Applies when | Ceremony |
| --- | --- | --- |
| **Trivial** | no schema change, no invariant touched (copy, labels, layout) | skip the grill; a one-paragraph mini-spec in the PR body is enough |
| **Standard** | new field/workflow, additive schema change | spec doc; grill only the uncertain deltas |
| **Risky** | touches money, the state machine, auth, or needs a destructive migration | full `grill-with-docs` session; check ADRs; update CONTEXT.md / write an ADR if the decision qualifies |

## 2. Spec doc (the contract)

For standard/risky tiers, draft `docs/specs/<kebab-feature>.md` (create the
directory on first use):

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
total = Σ lines − discount − trade-in | state machine | none
```

Grill the human only on the uncertain deltas (`grill-with-docs`), not on what
the codebase or ADRs already answer. The approved spec is the human gate —
after this point the loop runs without hand-holding.

## 3. Branch

Work on a feature branch: `git checkout -b feature/<kebab-description>` from
up-to-date `main`. Never on `main` (the `block-commit-on-main` hook and branch
protection both enforce this).

## 4. Tests first

Write the acceptance tests from the spec's criteria — one test per criterion,
named after it — plus unit tests for any new pure-domain logic. Run them: they
must fail for the right reason before any implementation exists.

## 5. Implement

- Write the minimal code that turns the tests green. Domain rules live in pure
  functions (money, state machine) so they stay testable without a DB.
- Respect the glossary (`CONTEXT.md`) in every identifier: `Quote`, not deal;
  `Customer`, not client. Amounts in integer euro cents via the `Money` helper.
- Schema change? Edit `schema.prisma`, run `prisma migrate dev`
  (vendored `prisma-cli` skill), and **commit the generated migration file**.
  Migrations must be expand–contract (ADR-0006) — production applies them in
  the build, and rollback reverts code, never schema.
- Expiry, statuses, totals: derive, don't store (ADR-0007, CONTEXT.md).

## 6. Gate (deterministic)

`npm run verify` — lint, typecheck, unit + invariant tests, build. Red → fix
and re-run. Never weaken an invariant test to get to green; if an invariant is
genuinely wrong, stop and raise it with the human (that's a domain decision,
not a test fix).

## 7. Domain review (blocking)

Run `domain-review` on the working-tree diff. Any `error` finding → `BLOCKED`:
fix and re-run until `PASS`. This is the last step before anything becomes
public.

## 8. Hand off to ship-change

With the gate green and review passed, run `ship-change` (commit → push → PR).
**Never commit or push without an explicit request from the user** — authorizing
the build run covers building; shipping is its own ack for risky-tier changes.

## Autonomy boundary (mirrors ADR-0004)

| Stage | Who |
| --- | --- |
| Tier, spec draft | auto |
| Spec approval (grill) | **human** — skipped for trivial tier |
| Tests → implement → gate → domain-review | auto |
| Commit / push / PR | human-triggered (`ship-change`) |
| Merge / deploy | **human ack** |

## Failure handling

- Gate or review keeps failing after 3 focused attempts → stop, summarize what
  was tried, ask the human. Don't thrash.
- Mid-implementation scope discovery (the spec missed something) → update the
  spec doc first, re-grill only that delta, then continue. The spec stays the
  single source of truth.
