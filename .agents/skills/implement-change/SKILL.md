---
name: implement-change
description: Implement a change end to end from a requirement — any new code, not only features (a fix without a production issue, a refactor). Tier the ceremony by risk, delegate the spec + docs to spec-change, derive tests first, implement through the gate and review-change, then hand off to open-change-pr. The primary day-2 agent (ADR-0002). Use as /implement-change <requirement>.
metadata:
  version: '2.0.0'
  category: workflow
---

# Implement Change

Turns a requirement into a verified, reviewed change ready for
`open-change-pr`. The entry point for **any** new code — feature, fix without a
production issue, refactor. (A live production bug enters through `triage-bug`
instead; both converge on the same tail.) The flow is spec-doc-driven
(ADR-0002): the spec is the contract, its acceptance criteria map 1:1 to test
names, and nothing ships that didn't pass the gate.

## 1. Tier the ceremony (ADR-0002)

Judge the blast radius of the requirement first, then scale the process:

| Tier | Applies when | Ceremony |
| --- | --- | --- |
| **Trivial** | no schema change, no invariant touched (copy, labels, layout) | skip the grill; a one-paragraph mini-spec in the PR body is enough |
| **Standard** | new field/workflow, additive schema change | spec doc via `spec-change`; grill only the uncertain deltas |
| **Risky** | touches money, the state machine, auth, or needs a destructive migration | full `spec-change` run with a `grill-with-docs` session; check ADRs; update CONTEXT.md / write an ADR if the decision qualifies |

Tiering lives **here** — `spec-change` receives the tier, it does not decide it.

## 2. Spec + docs (delegate to `spec-change`)

For standard/risky tiers, run `spec-change` with the requirement and the tier.
It drafts `docs/specs/<kebab-feature>.md`, grills the human on the uncertain
deltas, and updates CONTEXT.md / the ADRs as decisions crystallise. The
approved spec is the human gate — after this point the loop runs without
hand-holding.

Trivial tier skips this step entirely (mini-spec in the PR body).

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
- Schema change? Edit `schema.prisma`, run `prisma migrate dev`, and
  **commit the generated migration file**.
  Migrations must be expand–contract (ADR-0006) — production applies them in
  the build, and rollback reverts code, never schema.
- Expiry, statuses, totals: derive, don't store (ADR-0007, CONTEXT.md).

## 6. Gate (deterministic)

`npm run verify` — lint, typecheck, unit + invariant tests, build. Red → fix
and re-run. Never weaken an invariant test to get to green; if an invariant is
genuinely wrong, stop and raise it with the human (that's a domain decision,
not a test fix).

## 7. Review change (blocking)

Run `review-change` on the working-tree diff. Any `error` finding → `BLOCKED`:
fix and re-run until `PASS`. This is the last step before anything becomes
public.

## 8. Hand off to open-change-pr

With the gate green and review passed, run `open-change-pr`
(commit → push → PR). **Never commit or push without an explicit request from
the user** — authorizing the build run covers building; opening the PR is its
own ack for risky-tier changes.

## Autonomy boundary (mirrors ADR-0004)

| Stage | Who |
| --- | --- |
| Tier, spec draft (`spec-change`) | auto |
| Spec approval (grill) | **human** — skipped for trivial tier |
| Tests → implement → gate → review-change | auto |
| Commit / push / PR | human-triggered (`open-change-pr`) |
| Merge | agent, on explicit in-session approval (`merge-change-pr`, ADR-0009) |
| Deploy | **human ack** |

## Failure handling

- Gate or review keeps failing after 3 focused attempts → stop, summarize what
  was tried, ask the human. Don't thrash.
- Mid-implementation scope discovery (the spec missed something) → update the
  spec doc first (re-run `spec-change` on that delta only), then continue. The
  spec stays the single source of truth.
