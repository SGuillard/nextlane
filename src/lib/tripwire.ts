// Runtime tripwire (ADR-0004): the same invariants the gate enforces pre-ship
// are asserted against *stored* data in production. A violation means silent
// corruption — it auto-opens a `triage` GitHub issue with the entity and
// deployment id pre-filled, feeding the triage-bug agent's intake.
import { waitUntil } from "@vercel/functions";
import {
  checkQuoteIntegrity,
  type QuoteIntegritySnapshot,
} from "@/domain/quote";

function deploymentId(): string {
  return (
    process.env.VERCEL_DEPLOYMENT_ID ??
    process.env.VERCEL_GIT_COMMIT_SHA ??
    "local-dev"
  );
}

// Per-instance dedupe: a corrupt row is re-detected on every page view, but
// must not open an issue per view (repo flooding + PAT rate-limit burn). Only
// quotes whose issue was confirmed created/existing land here.
const reportedThisInstance = new Set<string>();
// Bound it so a long-lived warm instance can't grow the Set without limit. On
// overflow, clear it: the cross-instance open-issue search in
// openTriageIssueOnce still prevents duplicate issues after a reset, so the
// worst case is one redundant search per quote, never a duplicate issue.
const MAX_REPORTED = 1000;
// Attempts currently awaiting GitHub, so two near-simultaneous detections on
// the same warm instance don't both POST. Cleared when the attempt settles;
// only a successful attempt graduates to reportedThisInstance.
const inFlightThisInstance = new Set<string>();

const GITHUB_HEADERS = (token: string) => ({
  Authorization: `Bearer ${token}`,
  Accept: "application/vnd.github+json",
  "Content-Type": "application/json",
});

// Returns true when the corrupt quote is now covered by a triage issue
// (freshly created, or already open). Returns false when it is not — unconfigured,
// or the create failed — so the caller does NOT mark it reported and a later
// detection retries instead of losing the corruption silently.
async function openTriageIssueOnce(
  quoteId: string,
  title: string,
  body: string,
): Promise<boolean> {
  const token = process.env.GITHUB_ISSUES_TOKEN;
  const repo = process.env.GITHUB_REPO;
  if (!token || !repo) return false; // logged only — token is production-only config

  // Cross-instance dedupe: skip if an open tripwire issue for this quote
  // already exists (the in-memory Set only guards a single warm instance).
  const query = encodeURIComponent(
    `repo:${repo} is:issue is:open in:title "[tripwire] Quote ${quoteId}"`,
  );
  const search = await fetch(
    `https://api.github.com/search/issues?q=${query}`,
    { headers: GITHUB_HEADERS(token) },
  );
  if (search.ok) {
    const { total_count } = (await search.json()) as { total_count: number };
    if (total_count > 0) return true; // already covered by an open issue
  }
  // If the search itself failed (rate-limit / transient / permission), we
  // deliberately fall through and create: a rare duplicate triage issue is the
  // accepted cost of never silently dropping a detected invariant violation
  // (ADR-0004). Dedupe is best-effort; not-missing-corruption is not.

  const res = await fetch(`https://api.github.com/repos/${repo}/issues`, {
    method: "POST",
    headers: GITHUB_HEADERS(token),
    body: JSON.stringify({ title, body, labels: ["triage"] }),
  });
  if (!res.ok) {
    console.error(
      `[tripwire] failed to open issue: ${res.status} ${await res.text()}`,
    );
    return false;
  }
  return true;
}

// Never breaks or slows the request it rides on; waitUntil keeps the
// serverless instance alive until the report lands (a plain fire-and-forget
// promise can be frozen with the instance and silently dropped).
export function assertQuoteIntegrity(snapshot: QuoteIntegritySnapshot): void {
  const violations = checkQuoteIntegrity(snapshot);
  if (violations.length === 0) return;

  const title = `[tripwire] Quote ${snapshot.id} violates domain invariants`;
  const body = [
    "Runtime invariant violation detected (ADR-0004).",
    "",
    `- **Entity**: Quote \`${snapshot.id}\``,
    `- **Deployment**: \`${deploymentId()}\``,
    `- **Timestamp**: ${new Date().toISOString()}`,
    "",
    "**Violations**",
    ...violations.map((v) => `- ${v}`),
    "",
    "_Auto-opened by the runtime tripwire. Reproduce with a failing test before fixing (triage-bug)._",
  ].join("\n");

  // `title` already starts with "[tripwire] " — don't prefix it again.
  console.error(
    `${title}\n${violations.map((v) => `  - ${v}`).join("\n")}`,
  );

  // Skip if already reported, or an attempt for this quote is still in flight
  // on this instance (stops two near-simultaneous detections both POSTing).
  if (
    reportedThisInstance.has(snapshot.id) ||
    inFlightThisInstance.has(snapshot.id)
  ) {
    return;
  }
  inFlightThisInstance.add(snapshot.id);

  const report = openTriageIssueOnce(snapshot.id, title, body)
    .then((covered) => {
      // Mark reported only on confirmed coverage; a failed attempt stays
      // eligible for retry on the next detection.
      if (covered) {
        if (reportedThisInstance.size >= MAX_REPORTED) reportedThisInstance.clear();
        reportedThisInstance.add(snapshot.id);
      }
    })
    .catch((e) => console.error("[tripwire] issue creation failed", e))
    .finally(() => inFlightThisInstance.delete(snapshot.id));
  try {
    waitUntil(report);
  } catch {
    // Outside a Vercel request context (local dev, tests) waitUntil may
    // throw — the promise still runs on its own.
  }
}
