# Dependency upgrades: deterministic bot, AI only on failure

Routine dependency bumps are handled by **Dependabot**
(`.github/dependabot.yml`): weekly, minor + patch grouped into one batched PR,
majors as individual PRs. Every bump PR runs the same CI gate as any other
change. The AI enters only when a bump **fails the gate** — the red check is a
ready-made reproduction, so the PR is handed to `triage-bug` (ADR-0004), which
diagnoses the breakage and proposes the fix or the pin.

## Considered options

- **A dedicated `upgrade-deps` AI agent (rejected).** An agent running
  `npm outdated` → bump → verify would spend a model on work a deterministic,
  free bot does more reliably and on schedule. The only step where a model adds
  value is the failure branch — diagnosing *why* an upgrade breaks — and that
  is exactly what `triage-bug` already does. Adding a fourth agent would
  duplicate the triage flow for no new capability.
- **Dependabot + triage takeover (chosen).** Deterministic intake, existing
  gate as judge, existing agent for the hard part. No new machinery.

## Consequences

- A green grouped PR is a one-click human merge — trivial tier, per the
  ceremony-scales-by-risk rule (ADR-0002); the heterogeneous review (ADR-0005)
  is skipped for it.
- A red bump PR flows into `triage-bug` with the failing CI log as the repro
  contract; the fix (code adaptation or version pin) ships through the normal
  gate.
- The `npm` ecosystem entry is dormant until `package.json` lands with the app
  scaffold; the `github-actions` entry is active immediately (bumps
  `actions/checkout` etc. in `ci.yml`).
- Security updates and alerts are GitHub-native and free; no extra config.
