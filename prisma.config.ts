import "dotenv/config";
import { defineConfig } from "prisma/config";

// The CLI (migrate dev / migrate deploy) must use the DIRECT connection —
// DDL over the pooled pgbouncer URL is unreliable (ADR-0006). The app at
// runtime uses the pooled DATABASE_URL via the driver adapter instead.
//
// The placeholder keeps DB-less commands working where no DIRECT_URL exists
// (`prisma generate` in CI / postinstall parses this config but never
// connects). Commands that do connect (migrate, db seed) fail loudly on the
// placeholder host, which is the behavior we want.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url:
      process.env.DIRECT_URL ??
      "postgresql://placeholder:placeholder@localhost:5432/placeholder",
  },
});
