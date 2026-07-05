---
name: open-change-pr
description: Finalize an already-implemented, verified change — create a feature branch, conventional commit, push, and open a PR with a structured description via the gh CLI. The shared tail of implement-change and triage-bug. Use as /open-change-pr when the change is green and reviewed.
metadata:
  version: '1.1.0'
  category: workflow
---

# Open Change PR

Turns a finished, verified change into a pushed branch and a pull request. Runs
**after** the gate is green and `review-change` has passed. No ticket system, no
changesets — the spec doc is the source of truth.

## Preconditions

- There are changes to ship (`git status` is not clean).
- `npm run verify` is green (lint, typecheck, tests, build, invariants).
- `review-change` passed with no error-severity findings.
- **Never commit or push without an explicit request from the user.**

## Workflow

### 1. Branch

- If on `main`/`master`, create a branch from `main`, prefixed by the change
  type: `feature/<kebab-description>` for features,
  `fix/<kebab-description>` for bug fixes (the `triage-bug` hand-off).
- If already on a feature/fix branch, keep using it.

### 2. Commit (Conventional Commits)

- `git add -A`
- Subject: `type: description` where type is one of
  `feat | fix | chore | refactor | docs | test | perf`.
- One clear subject line; add a body only when the *why* isn't obvious.
- End AI-authored commits with the trailer:
  `Co-Authored-By: Claude <noreply@anthropic.com>`

### 3. Push

- `git push -u origin <branch>`

### 4. Open the PR (gh CLI, current repo's origin)

`gh pr create --base main --title "<conventional title>" --body "<body>"`

Body sections:

```markdown
## Summary
- Bullet points of what changed and why.

## Spec
Link to docs/specs/<feature>.md and the acceptance criteria it satisfies.

## Type of change
- [ ] Feature
- [ ] Fix
- [ ] Refactor
- [ ] Docs

## Test plan
How to verify, and which acceptance tests cover the change.
```

- No reviewers assigned (solo project).
- Do **not** hardcode a repo — `gh` uses the current repository's origin.
- End the PR body with:
  `🤖 Generated with [Claude Code](https://claude.com/claude-code)`

### 5. Summary

Print: branch name, commit subject, PR url.

### 6. Hand off to `/merge-change-pr`

`open-change-pr` ends the moment the PR is open. Driving that PR to merged —
waiting for CI, launching the advisory non-blocking Copilot review, walking each
review comment, and merging on the user's approval — is `/merge-change-pr`'s
job (ADR-0009). Point the user there.

## Notes

- AI review is **not** run here — `review-change` already ran as a blocking
  step before this skill, on the working-tree diff. `open-change-pr` only
  commits and opens the PR; `/merge-change-pr` takes it from there.
