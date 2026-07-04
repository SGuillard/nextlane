# Migrations run in the Vercel production build

Schema migrations are applied by the production build itself: the `vercel-build`
script runs `prisma generate && prisma migrate deploy && next build`, gated to
`VERCEL_ENV=production`. Preview builds skip `migrate deploy` and run against the
schema production already has. Migrations connect over `DIRECT_URL` (direct
:5432 connection); the app at runtime uses the pooled `DATABASE_URL`
(pgbouncer, :6543), which cannot run DDL reliably.

## Considered options

- **CI job applies migrations, then deploy (rejected).** Vercel's git
  integration builds `main` the moment the merge lands, so a separate CI
  migrate job races the deploy — new code can serve traffic before the schema
  exists. Fixing the race means disabling auto-deploy and deploying from CI,
  which forfeits the zero-config previews-per-PR we rely on (operations.md).
- **Migrate inside the production build (chosen).** The schema change and the
  code that needs it ship as one unit, ordered schema-before-serve, with no
  extra pipeline. The build fails loudly if the migration fails, so a broken
  migration never serves.

## Consequences

- **Migrations must be expand–contract (backward compatible).** Two reasons:
  instant rollback (operations.md) reverts *code, never schema*, so the
  previous deployment must run against the new schema; and previews run
  not-yet-merged code against production's schema. Destructive changes
  (drop/rename) are split into expand → migrate data → contract PRs.
- **Known preview limitation:** a preview whose PR *introduces* a migration may
  error until merge (its code expects columns production doesn't have yet).
  Accepted at this scale; verify those PRs locally. Revisit with Supabase
  branch databases if it starts to bite.
- **Day-2 "migration generation" is this path:** `build-feature` edits
  `schema.prisma`, runs `prisma migrate dev` locally (vendored `prisma-cli`
  skill), commits the generated migration file, and the normal gate + merge
  applies it in production. No separate migrate agent needed.
- Required env vars (`DATABASE_URL` pooled, `DIRECT_URL` direct) are recorded
  in [operations.md](../operations.md).
