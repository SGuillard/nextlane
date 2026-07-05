# Nextlane — Quote slice + AI rails

A thin **Sales Deal / Quote** slice of a Dealer Management System, and — the
actual product — the AI-engineering rails that let an agent keep building and
operating it after day one: rules, reusable skills, day-2 agents, and an
eval/verification loop.

- **Live**: [https://nextlane-eight.vercel.app/](https://nextlane-eight.vercel.app/)
- **Demo login**: `demo@nextlane.test` / `demo-nextlane-2026`
- **Domain**: one dealership's staff assemble priced offers (Quotes) —
  glossary in [CONTEXT.md](CONTEXT.md), lifecycle `draft → sent → accepted | declined | expired`, total always derived:
  `Σ line items − discount − trade-in credit`.
- **GitHub CLI required**: [gh](https://cli.github.com/) installed and
  authenticated (`gh auth login`) — `/open-change-pr` and `/merge-change-pr`
  push, open PRs, read checks, and merge via it.

## The four artifacts

| #   | Artifact                    | Where                                                                                                                                                                                                                                                                                                                |
| --- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 01  | Agent config & rules        | [AGENTS.md](AGENTS.md) (`CLAUDE.md` is a symlink to it) · [CONTEXT.md](CONTEXT.md) · [docs/adr/](docs/adr/)                                                                                                                                                                                                          |
| 02  | Reusable skills & subagents | [.agents/skills/](.agents/skills/) — `review-change` (domain + code + security agents, always all three, in parallel), `spec-change`, `open-change-pr`, `merge-change-pr`, `grill-with-docs`                                                                                                                         |
| 03  | Day-2 agents                | [`implement-change`](.agents/skills/implement-change/SKILL.md) · [`triage-bug`](.agents/skills/triage-bug/SKILL.md) · migrations inside implement-change ([ADR-0006](docs/adr/0006-migrations-at-deploy.md)) · dependency upgrades = Dependabot + triage takeover ([ADR-0008](docs/adr/0008-dependency-upgrades.md)) |
| 04  | Eval & verification loop    | `npm run verify` + [CI](.github/workflows/ci.yml) (deterministic gate) · [eval/](eval/README.md) (evals for the rails themselves) · blocking pre-PR [`review-change`](.agents/skills/review-change/SKILL.md)                                                                                                         |

## The verification loop

```mermaid
flowchart TB
  subgraph entry["Entry points"]
    IMP["/implement-change\n(spec + docs via /spec-change)"]
    TRI["/triage-bug\n(failing repro test first)"]
  end

  subgraph ship["Pre-ship rail (every change)"]
    GATE["Gate\nnpm run verify"]
    REV["/review-change\nblocking pre-PR review\n3 subagents: domain, code, security"]
    OPEN["/open-change-pr\ncommit, push, open PR via gh\n(on explicit request)"]
    MERGE["/merge-change-pr\nCI + advisory Copilot review\nmerge on explicit approval"]
  end

  subgraph prod["Post-ship observe"]
    DEPLOY["Deploy"]
    TW["Runtime tripwires"]
    ISSUE["Auto-open triage issue"]
  end

  IMP --> GATE
  GATE --> REV
  REV --> OPEN
  OPEN --> MERGE
  MERGE --> DEPLOY
  DEPLOY --> TW
  TW --> ISSUE
  ISSUE --> TRI
  TRI --> GATE
```

Decisions and their why: [docs/adr/](docs/adr/). Deliberate non-goals:
multi-tenancy ([ADR-0003](docs/adr/0003-single-dealership.md)), OAuth
([ADR-0001](docs/adr/0001-stack-and-auth.md)), on-call log sweeps at current
scale ([ADR-0004](docs/adr/0004-production-bug-triage.md)).

`npm run verify` = lint + typecheck + tests + build. It is deliberately
DB-free (domain logic is pure), so CI needs no secrets.

## Run the day-2 agents yourself

Inside a Claude Code session in this repo:

- **Feature**: `/implement-change add an internal note field to quotes` —
  tiers the ceremony, writes a spec to `docs/specs/` (via `/spec-change`),
  derives failing tests, implements, gates, reviews. Golden specs to try:
  [eval/builder/specs/](eval/builder/specs/).
- **Bug**: file an issue with the
  [bug template](.github/ISSUE_TEMPLATE/bug.yml) (or let a runtime tripwire
  open one), then `/triage-bug <issue number>` — failing repro test first,
  then the fix, through the same gate.
- **Review only**: `/review-change` on any working-tree diff — blocks on any
  error-severity finding from the domain, code, or security agents.
- **Rails regression**: see [Evals](#evals) below.

## Evals

`npm run verify` asks **is the app correct?** The [eval/](eval/README.md) suite
asks **is the AI machinery still good?** (ADR-0002). Run it when a skill, agent
prompt, or `CLAUDE.md` changes — not on every PR: it puts a live model in the
loop, so it is slow, costs tokens, and is non-deterministic. CI stays the
per-PR merge gate; evals regression-test the layer above it.

```mermaid
flowchart TB
  subgraph every["Every change — deterministic"]
    VERIFY["npm run verify\nis the app correct?\nCI merge gate"]
  end

  subgraph ondemand["Rails change only — live model"]
    subgraph reviewer["Reviewer eval"]
      PATCH["Labelled patches\nbad-* → must flag error\ngood-* → must stay silent"]
      DOM["Domain agent\n(review-change prompt)"]
      RSCORE["./eval/reviewer/run.sh\nrecall + precision"]
      PATCH --> DOM --> RSCORE
    end

    subgraph builder["Builder eval"]
      GOLD["Golden specs"]
      IMP["/implement-change\n(disposable worktree)"]
      BSCORE["gate · review · spec fidelity · tier"]
      GOLD --> IMP --> BSCORE
    end
  end
```

Details and commands: [eval/README.md](eval/README.md).

## Stack

Next.js (App Router) + TypeScript · Prisma 7 over Postgres (Supabase) · Better
Auth (email/password) · Vercel — rationale in
[ADR-0001](docs/adr/0001-stack-and-auth.md). Deploy mechanics (migrations in
the production build, previews, rollback, env vars):
[ADR-0006](docs/adr/0006-migrations-at-deploy.md) +
[docs/operations.md](docs/operations.md).
