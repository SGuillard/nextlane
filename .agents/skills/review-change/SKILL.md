---
name: review-change
description: Blocking review of the working-tree diff BEFORE a PR is opened. Always runs three agents in parallel — domain, code, security — and checks the diff against CONTEXT.md, the ADRs, and the project invariants. A blocking self-check inside implement-change / triage-bug. Use as /review-change.
metadata:
  version: '2.1.0'
  category: review
---

# Review Change

Reviews the current change against the project's domain model, code quality,
and security posture **before it ships**. Blocking: if any error-severity
finding remains, the change must not proceed to `open-change-pr` — fix and
re-run.

## When it runs

The last step of `implement-change` / `triage-bug`, after the gate
(`npm run verify`) is green and before `open-change-pr`. It operates on the
**working-tree diff**, not a GitHub PR — the goal is to catch problems before
anything is public.

## Input

The cumulative diff of the change:

```bash
git diff main...HEAD   # committed work on the feature branch
git diff               # plus any uncommitted changes
```

If the combined diff is empty, report "nothing to review" and stop.

## Steps

1. Collect the diff (above).
2. Launch the three agents in parallel, in a single message — all three always
   run, none is optional (prompts in [AGENTS.md](./AGENTS.md)):
   - the **domain agent**,
   - the **code agent** (guided by the `code-review` skill),
   - the **security agent** (guided by the `security-review` skill).
3. The domain agent checks the diff against:
   - **Glossary** (`CONTEXT.md`) — flag terms that drift from the canonical
     language (e.g. `deal`/`order`/`proposal` where the term is `Quote`).
   - **Money invariant** — amounts are integer euro cents (EUR is the only
     currency) via the `Money` helper, never floats;
     `total = Σ(line items) − discount − trade-in credit`.
   - **State machine** — forward-only; no edits to `sent`/`accepted`/`declined`/
     `expired` quotes; no illegal transitions. `expired` is derived at read time
     from `expiresAt` (ADR-0007), never flipped by a background job — flag
     accept/decline paths that don't check expiry.
   - **ADRs** (`docs/adr/`) — e.g. no speculative multi-tenancy (ADR-0003);
     stack and auth conventions (ADR-0001); verification-loop rules (ADR-0002).
4. Aggregate findings, dedupe, sort by file then line.
5. Print findings grouped by severity (`error` / `warn` / `info`).
6. **Gate:** if any `error` finding remains, print `BLOCKED` and the fix list,
   and stop the loop. Otherwise print `PASS`.

No GitHub interaction — this runs before the PR exists. `open-change-pr` opens
the PR afterwards.
