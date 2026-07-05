# Workflow skill names describe the pipeline; spec-change extracted

Status: accepted (2026-07-05).

The workflow skills are renamed so the pipeline reads as one family, and the
spec/documentation front-half of the implementer is extracted into its own
skill:

| Before | After | Stage |
| --- | --- | --- |
| `build-feature` | `implement-change` | entry: any new code (feature, fix without a production issue, refactor); orchestrates the pipeline |
| — (inside `build-feature`) | `spec-change` | spec doc + CONTEXT.md/ADR updates, grilled via `grill-with-docs` |
| `review-change` | `review-change` (unchanged) | blocking pre-PR review of the working-tree diff |
| `ship-change` | `open-change-pr` | branch, conventional commit, push, open the PR |
| `land-change` | `merge-change-pr` | CI wait, Copilot review pass, merge on in-session approval |
| `triage-bug` | `triage-bug` (unchanged) | entry: production bugs; converges on the same tail |

## Why

- **`build-feature` implied feature-only.** It is the entry point for *any*
  new code — a fix without a production issue, a refactor — not just features.
  `implement-change` names the intent.
- **`ship-change` vs `land-change` were indistinguishable**, and "ship" reads
  as *deploy* in common usage, which it never did — deploy stays a separate
  human ack (ADR-0004). The new names encode the artifact each stage operates
  on: `-change` stages act on the working tree, `-change-pr` stages act on the
  change's pull request. `open-change-pr` opens it; `merge-change-pr` drives it
  to merged.
- **Names encode intent, not step lists.** Each name is the stage's
  destination (`merge-change-pr` also waits for CI and walks review comments),
  the same way `implement-change` also tiers, tests, and gates. Step-list
  names rot when a step changes.
- **Verb-first, not a `change-` prefix.** A `change-` prefix misreads as the
  verb *change* (`change-spec` = "modify the spec"), and alphabetical grouping
  would not follow pipeline order anyway. The shared `-change` object does the
  family-signaling.

## Why extract `spec-change`

The spec/doc front-half of `build-feature` had two callers hidden in one
skill: the feature pipeline, and standalone documentation/decision work
(an ADR without code, a glossary sharpening). `spec-change` now owns drafting
`docs/specs/<feature>.md`, grilling the uncertain deltas, and updating
CONTEXT.md / writing ADRs. Boundaries:

- `grill-with-docs` is unchanged — it stays the interrogation *engine*;
  `spec-change` is the pipeline *stage* that feeds it.
- **Tiering stays in `implement-change`** — the tier gates the whole pipeline
  (a trivial tier never reaches `spec-change`), so the caller decides it and
  passes it in.
- `spec-change` writes no application code, no schema, no tests.

## Consequences

- Older ADRs (0002, 0004, 0005, 0006, 0009) are updated in place where they
  describe the living process; ADRs 0005 and 0009 keep a "(named `/land-change`
  when this was written)" note at first mention. This ADR is the rename record.
- `.claude/skills/` symlinks follow the new directory names;
  `grill-me`/`grill-with-docs` are untouched.
- A rails change of this size runs the evals in `eval/` before shipping
  (ADR-0002). The reviewer eval is unaffected (the domain-agent prompt in
  `review-change/AGENTS.md` did not change); the builder eval exercises the
  renamed `/implement-change` end to end.
