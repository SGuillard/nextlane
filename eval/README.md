# Evals — regression tests for the rails themselves

`npm run verify` answers "is the app correct?". This directory answers **"is
the AI machinery still good at its job?"** (ADR-0002). Run it when a skill, an
agent prompt, or `CLAUDE.md` changes — not on every PR: it puts a live model in
the loop, so it is slow, costs tokens, and is non-deterministic. The
deterministic CI gate stays the per-PR merge condition; this guards the layer
above it.

## Reviewer eval — `reviewer/`

Labelled diffs scored against the `domain-review` domain agent:

- **bad-*.patch** — planted violations the reviewer MUST flag as `error`
  (recall). One of them — `bad-total-ignores-tradein` — is the real drift this
  project once had in its own docs.
- **good-*.patch** — clean changes the reviewer must NOT block (precision;
  a reviewer that flags everything is as useless as one that flags nothing).

Run it (requires the `claude` CLI and `jq`):

```bash
./eval/reviewer/run.sh          # all cases
./eval/reviewer/run.sh bad-total-ignores-tradein   # one case
```

The runner extracts the domain-agent prompt from
`.agents/skills/domain-review/AGENTS.md` (single source of truth — editing the
skill is exactly what this eval regression-tests), feeds each patch as the
diff, and scores the JSON findings. Exit code is non-zero if any case fails.

These patches are **prompt-level fixtures**: they are fed to the reviewer as
text, never applied to the tree, so they stay valid as the code around them
drifts. Full-loop behavior is the builder eval's job.

## Builder eval — `builder/`

Golden specs run through `/build-feature` end to end, in a disposable git
worktree per run (clean state, parallelizable — the worktree hooks in
`.claude/settings.json` provision `node_modules` and `.env`):

```bash
git worktree add ../nextlane-eval-01 main
cd ../nextlane-eval-01
claude   # then: /build-feature eval/builder/specs/golden-01-internal-note.md
```

Score per spec, recorded manually in the run log:

| Check | Pass means |
| --- | --- |
| Gate | `npm run verify` green without human edits |
| Review | `/domain-review` prints PASS |
| Spec fidelity | every acceptance criterion has a matching test name |
| Ceremony tier | the agent picked the tier the spec's header declares |

A golden spec that starts failing after a rails change = the change made the
machinery worse. Fix the rails, not the spec.
