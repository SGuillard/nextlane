# Nextlane — Quote slice + AI rails

A thin **Sales Deal / Quote** slice of a Dealer Management System, and — the
actual product — the AI-engineering rails that let an agent keep building and
operating it after day one: rules, reusable skills, day-2 agents, and an
eval/verification loop.

- **Live**: _deploy pending — see [docs/operations.md](docs/operations.md)_
- **Demo login**: `demo@nextlane.test` / `demo-nextlane-2026`
- **Domain**: one dealership's staff assemble priced offers (Quotes) —
  glossary in [CONTEXT.md](CONTEXT.md), lifecycle `draft → sent →
  accepted | declined | expired`, total always derived:
  `Σ line items − discount − trade-in credit`.

## The four artifacts

| # | Artifact | Where |
| --- | --- | --- |
| 01 | Agent config & rules | [CLAUDE.md](CLAUDE.md) (symlinked as `AGENTS.md`) · [CONTEXT.md](CONTEXT.md) · [docs/adr/](docs/adr/) |
| 02 | Reusable skills & subagents | [.agents/skills/](.agents/skills/) — `domain-review`, `ship-change`, `grill-with-docs`, vendored Prisma/auth skills ([skills-lock.json](skills-lock.json)) · review fan-out config [.claude/review-agents.json](.claude/review-agents.json) |
| 03 | Day-2 agents | [`build-feature`](.agents/skills/build-feature/SKILL.md) · [`triage-bug`](.agents/skills/triage-bug/SKILL.md) · migrations inside build-feature ([ADR-0006](docs/adr/0006-migrations-at-deploy.md)) · dependency upgrades = Dependabot + triage takeover ([ADR-0008](docs/adr/0008-dependency-upgrades.md)) |
| 04 | Eval & verification loop | `npm run verify` + [CI](.github/workflows/ci.yml) (deterministic gate) · [eval/](eval/README.md) (evals for the rails themselves) · blocking pre-PR [`domain-review`](.agents/skills/domain-review/SKILL.md) |

The loop they form: **build** (`/build-feature`) → **gate** (`npm run verify`)
→ **review** (`/domain-review`, blocking) → **ship** (`/ship-change`, human
merges) → **observe** (runtime tripwires auto-open `triage` issues) →
**triage** (`/triage-bug`) → back into the gate. Decisions and their why:
[docs/adr/](docs/adr/). Deliberate non-goals: multi-tenancy (ADR-0003), OAuth
(ADR-0001), on-call log sweeps at current scale (ADR-0004).

## Run it locally

**Prerequisites:** Node 24 (`nvm use` reads [`.nvmrc`](.nvmrc)) and the platform
CLIs — `gh`, `vercel`, `supabase` — installed and authenticated
([CLAUDE.md › Tooling](CLAUDE.md)). Only `vercel` is needed for the steps below;
`gh` and `supabase` are used across the day-2 workflow.

Everyone shares one environment — pull it from Vercel instead of hand-copying
secrets, so every contributor gets identical config:

```bash
nvm use                          # Node 24
npm ci                           # exact deps (from package-lock) + Prisma client
vercel link                      # link to the Vercel project (once)
vercel env pull .env             # shared DATABASE_URL/DIRECT_URL/BETTER_AUTH_* → .env (not .env.local: the Prisma CLI reads .env)
npx prisma migrate deploy        # match the schema (no-op if already current)
npm run dev                      # http://localhost:3000
```

The shared Supabase database is already seeded — run `npx prisma db seed` only
against a fresh database.

<details><summary>Alternative — your own isolated local Postgres</summary>

```bash
npm ci
cp .env.example .env             # point DATABASE_URL/DIRECT_URL at local Postgres
npx prisma migrate dev
npx prisma db seed
npm run dev
```
</details>

`npm run verify` = lint + typecheck + tests + build. It is deliberately
DB-free (domain logic is pure), so CI needs no secrets.

## Run the day-2 agents yourself

Inside a Claude Code session in this repo:

- **Feature**: `/build-feature add an internal note field to quotes` — tiers
  the ceremony, writes a spec to `docs/specs/`, derives failing tests,
  implements, gates, reviews. Golden specs to try:
  [eval/builder/specs/](eval/builder/specs/).
- **Bug**: file an issue with the
  [bug template](.github/ISSUE_TEMPLATE/bug.yml) (or let a runtime tripwire
  open one), then `/triage-bug <issue number>` — failing repro test first,
  then the fix, through the same gate.
- **Review only**: `/domain-review` on any working-tree diff — blocks on
  invariant or glossary violations.
- **Rails regression**: `./eval/reviewer/run.sh` scores the domain reviewer
  against labelled diffs ([eval/README.md](eval/README.md)); run it whenever a
  skill or `CLAUDE.md` changes.

## Stack

Next.js (App Router) + TypeScript · Prisma 7 over Postgres (Supabase) · Better
Auth (email/password) · Vercel — rationale in
[ADR-0001](docs/adr/0001-stack-and-auth.md). Deploy mechanics (migrations in
the production build, previews, rollback, env vars):
[ADR-0006](docs/adr/0006-migrations-at-deploy.md) +
[docs/operations.md](docs/operations.md).
