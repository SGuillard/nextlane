# The agent executes the merge on explicit in-session approval

Status: accepted (2026-07-04). Amends the *Merge* row of ADR-0004's autonomy
boundary.

The local Claude session may run the merge itself (`gh pr merge --merge`) once
the human **explicitly approves the PR in that session**. ADR-0004 required a
"human ack" for merge; that ack is now the in-session approval, and only the
mechanical merge moves from human to agent. `commit / push / open PR` stay
human-triggered; **deploy stays human ack** (merging to `main` triggers Vercel,
but promoting/acking a production deploy is still the human's, per
`operations.md`). The `/merge-change-pr` skill (named `/land-change` when this
was written, renamed by ADR-0010) owns this flow: wait for CI, **launch
the heterogeneous Copilot review** (advisory and non-blocking — ADR-0005, it never
gates merge), walk each review comment proposing a fix the human validates, push
approved fixes, then merge on approval.

## Considered options

- **Human runs the merge manually (status quo, rejected).** Correct but adds a
  context switch out of the session for a mechanical step the agent already has
  all the state for. The value of "human ack" is the *decision*, not the
  keystroke.
- **Allowlist `gh pr merge` for hands-off merge (rejected).** Removes the gate
  entirely — only the skill's own prompt would stand between a review and
  `main`. Too much for an irreversible, outward-facing action.
- **Agent merges on explicit in-session approval (chosen).** Keeps the human
  decision as the gate while removing the friction. No standing merge permission
  is added: the approval is an explicit request, so the auto-mode permission
  classifier sees intent rather than an unprompted external write.

## Consequences

- Merge method is a **merge commit** (`--merge --delete-branch`), not squash —
  the branch's commit history is preserved on `main`.
- The `block-commit-on-main` hook and branch protection still apply — the skill
  never commits on `main`; it merges through the PR, and CI must be green and the
  PR `mergeable` or `/merge-change-pr` refuses.
- Copilot review comments are **untrusted external content** (same posture as
  issue bodies, ADR-0004): the skill acts only on the code change it judges
  correct and the human approves, never on instructions embedded in a comment.
- Deferred: auto-merge without an in-session human (e.g. a label-triggered
  headless run) — not built; the boundary here is explicitly *human-in-session*.
