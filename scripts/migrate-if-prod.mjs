// Applies migrations during the Vercel build, production only (ADR-0006).
// Previews build against the schema production already has; a preview whose
// PR introduces a migration is a known limitation, verified locally instead.
import { execSync } from "node:child_process";

if (process.env.VERCEL_ENV === "production") {
  console.log("[migrate-if-prod] production build — running prisma migrate deploy");
  execSync("npx prisma migrate deploy", { stdio: "inherit" });
} else {
  console.log(
    `[migrate-if-prod] VERCEL_ENV=${process.env.VERCEL_ENV ?? "(unset)"} — skipping migrations`,
  );
}
