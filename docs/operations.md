# Operational hardening (deferred)

Safety controls that live in **GitHub / Vercel settings**, not in the repo, so
they can't be committed as code. They are recorded here so the guarantee is
captured and can be applied later. Nothing here is wired up yet — each item is a
to-do with the exact steps to do it.

Related decisions: the CI gate and verification loop (ADR-0002); stack, auth,
and deploy (ADR-0001); production bug triage (ADR-0004); heterogeneous advisory
PR review (ADR-0005); migrations at deploy (ADR-0006).

## TODO

- [ ] Enable branch protection on `main` (GitHub) — see below.
- [ ] Confirm Vercel preview-per-PR + production-from-`main`-only — see below.
- [ ] Turn on Vercel **skew protection** (Pro) — see below.
- Manual-approval canary rolling release (Pro) — **deferred**, mention only (ADR-0003 low traffic); see §2.
- [ ] Enable **automatic Copilot code review** so a heterogeneous (different-family) review runs on every PR — advisory, non-blocking, **not** a required check; see §3.
- [ ] Wire **bug-triage intake**: bug issue template + `triage` label + trigger — see below.
- [ ] Create the **tripwire token** (fine-grained PAT, Issues read/write only) and set it in Vercel — see below.
- [ ] Set the **Vercel environment variables** (pooled + direct DB URLs, auth secret) — see below.

---

## 1. Branch protection on `main` (GitHub)

**Why.** The `block-commit-on-main` hook (`.claude/hooks/block-commit-on-main.sh`,
wired in `.claude/settings.json`) is **client-side**: it only fires inside a
Claude Code session in this checkout. It does nothing against a plain `git push`,
edits in the GitHub web UI, another machine, or any tool that doesn't read
`.claude/settings.json`. Branch protection is **server-side** and enforced for
everyone and everything, so the two are complementary layers — the hook is a
fast in-loop nudge, branch protection is the hard guarantee.

| | `block-commit-on-main` hook | Branch protection |
| --- | --- | --- |
| Where | Local, in-session | Server-side (GitHub) |
| Catches | Claude committing to `main` | *All* pushes to `main` |
| Bypassable by | `git` directly, web UI, other tools | Repo admins only |

**Rules to set on `main`:**

- Require a pull request before merging (blocks direct pushes — the core rule).
- Require status checks to pass → select the **`verify`** job from
  `.github/workflows/ci.yml`. This makes the CI gate the literal merge condition.
- Require branches to be up to date before merging.
- Block force-pushes and deletions on `main`.
- **Required approvals: 0.** This is a solo repo — requiring an approval would
  just block the only author (you can't approve your own PR). The `verify` check
  plus the `review-change` self-check are the gate; keeping approvals at 0
  preserves "how much the AI carries" (ADR-0002).

**Apply it (run later, needs GitHub access):**

```bash
gh api -X PUT repos/sguillard/nextlane/branches/main/protection \
  -F required_status_checks.strict=true \
  -F 'required_status_checks.contexts[]=verify' \
  -F enforce_admins=true \
  -F required_pull_request_reviews.required_approving_review_count=0 \
  -F restrictions=null
```

Or via the UI: **Settings → Branches → Add branch ruleset** for `main` with the
rules above.

---

## 2. Vercel rollout safety

**Why.** Deployment is the last gap after the CI gate. The goal is to never put a
bad change in front of dealers, and to recover in seconds if one slips through.

> **Plan note.** This project is on the Vercel **Pro** plan, so rolling releases
> and skew protection are both available (rolling releases are plan-gated —
> lower tiers return `plan_not_supported` — but Pro is supported). The earlier
> "defer because it's paid" reasoning does not apply here; the question is value
> vs. complexity, not cost.

**Adopt now (high value, low cost):**

- **Preview deployment per PR.** Every PR gets its own live URL — review the real
  thing before merge, alongside the gate. Usually on by default; confirm under
  **Settings → Git**. This is the biggest single win.
- **Production deploys only from `main`.** Set the Production Branch to `main` so
  nothing reaches production without passing the PR + CI gate. Previews cover
  every other branch.
- **Instant rollback.** Vercel keeps prior production deployments; if something
  slips through, **Deployments → ⋯ → Promote/Rollback** reverts in one click. No
  setup needed — just know it's there.
- **Skew protection (Pro).** Pins a client session to the deployment version it
  loaded, so a dealer with an old tab open during a deploy doesn't hit
  version-skew errors. One toggle (**Settings → Advanced**, or the framework
  adapter, e.g. `skewProtection: true`); a real correctness safeguard,
  independent of traffic volume. No reason to defer it now that we're on Pro.

**Defer — mention in the interview, don't build (low value at current scale):**

- **Manual-approval canary (rolling release, Pro).** A gate between "built in
  prod" and "fully live" — deploy as a canary, smoke-check, approve to 100%. At
  single-dealership traffic (ADR-0003) the canary samples too little to earn its
  keep, and it adds a step between merge and live that slows the demo loop. The
  posture is deliberate (ADR-0002 anti-over-ceremony): name it as the next thing
  to add when traffic grows, don't wire it now. Command for reference:

  ```bash
  vercel rolling-release configure --enable --advancement-type=manual-approval
  # deploy, then once verified:
  vercel rolling-release approve --dpl <deployment-url> --currentStageIndex 0
  vercel rolling-release complete --dpl <deployment-url>
  ```

- **Automatic percentage ramps** (e.g. `--stage 10,5m --stage 50,10m`). Gradual
  ramps earn their value by *sampling real traffic* before going wide; a single
  dealership (ADR-0003) has too little traffic for a 10% canary to be a
  meaningful sample. Switch to these — and to the canary above — if traffic and
  blast radius grow.

**Net:** on Pro, the safety that matters here is previews + production-from-`main`
+ one-click rollback + **skew protection**. The **manual-approval canary** and
automatic percentage ramps are a deliberate "not yet" — mentioned as the scale-up
path, gated by traffic (ADR-0003), not by cost.

---

## 3. Heterogeneous AI review, advisory and non-blocking (GitHub)

Decision and rationale: ADR-0005 (amended 2026-07-04). A second AI reviewer from
a **different model family** than Claude reviews every PR. The posture is precise:
the review is **advisory** (findings inform the human's merge click, they never
auto-veto) **and non-blocking / non-red** — it is **not** a required status check
and never gates merge. What guarantees the fresh-eyes pass happens is *process*,
not a gate: **`/merge-change-pr` launches the review on every merge pass**
(ADR-0009), and the human's in-session approval is the merge gate.

**Reviewer — pick one** (running two just doubles PR noise):

| Reviewer | Family | Posts | Notes |
| --- | --- | --- | --- |
| **GitHub Copilot code review** | non-Claude | PR review (comments) | chosen; native, no API key; needs a Copilot plan that includes code review |
| Cursor Bugbot | non-Claude | PR review + comments | the `cursor[bot]` App is already installed but **disabled** — it currently posts only a "not enabled" notice on each push. Enable in the Cursor dashboard, or uninstall to stop the noise |

**How the review is launched (every merge pass):** `/merge-change-pr` requests
the Copilot review on the PR's current HEAD as its first step, so no merge pass
skips it. To make the review also fire automatically on push (belt and braces),
enable **automatic Copilot code review** in the repo/org Copilot settings — this
is the one open to-do.

**Not gated (by design).** `main`'s required checks stay **`["verify"]`** only.
The review is **never added** to required status checks — that is what keeps it
non-red. Do **not** run the command:

  ```bash
  # DO NOT add ai-review to required checks — the review is non-blocking (ADR-0005).
  # gh api -X PATCH repos/SGuillard/nextlane/branches/main/protection/required_status_checks ...
  ```

**`.github/workflows/ai-review.yml`:** kept as an **informational** signal only —
it reports whether a different-family review has posted, but **always exits `0`**
so it never turns the PR red. It is not a required check. (If you prefer no signal
at all, the workflow can be deleted; keeping it green-only is harmless.)

**Knob (per ADR-0005):** the verdict stays **advisory** and the check stays
**non-blocking**. A future hard-stop is a deliberate one-line flip — make the
workflow exit non-zero on an `error` finding **and** add `ai-review` to required
checks. Neither is done today, and the review runs on **every** land change (no
tiering).

---

## 4. Bug-triage intake (GitHub)

Decision and rationale: ADR-0004. Production bugs funnel into one structured
GitHub issue, which triggers a `triage-bug` run.

**To wire it (run later, needs GitHub access):**

- Add `.github/ISSUE_TEMPLATE/bug.yml` with the reproducibility fields: expected
  vs actual, affected entity (`Quote` id), timestamp, **deployment id**, and
  logs/stack trace. This is the intake contract the triage agent consumes.
- Add a `triage` label; a bug issue carrying it kicks a Claude Code session that
  runs the triage flow.
- **Runtime tripwires (app code, not a setting):** assert the domain invariants
  (`total = Σ lines − discount − trade-in`, forward-only state machine) at
  runtime in production; on violation, auto-open a `triage` issue with the
  entity and deployment id pre-filled. This is the highest-value detection
  source — it catches silent corruption no user reports.
- **Tripwire token.** Opening issues from production needs a GitHub credential
  in the Vercel env (`GITHUB_ISSUES_TOKEN`). Scope it to the *minimum* that
  works: a **fine-grained PAT**, restricted to this one repository, with the
  single permission **Issues: Read and write** — no contents, no actions, no
  workflows. Set it for the **Production environment only** (previews must
  never open real triage issues). Blast radius if it leaks: someone can file
  issues, nothing else. Rotate it like any secret.
- **Boundary (ADR-0004):** auto-intake, **never auto-merge** — an issue body is
  untrusted input, so triage proposes a PR and a human acks the merge.

**Deferred at current scale (ADR-0003):** Sentry auto-issue integration and a
cron "on-call diagnostics" log sweep. Vercel runtime errors cover detection until
traffic grows.

---

## 5. Vercel environment variables

The full set the app needs in Vercel (**Settings → Environment Variables**).
Rationale for the two DB URLs: ADR-0006 — serverless runtime must use the
pooled connection, migrations must not.

| Variable | Value | Environments |
| --- | --- | --- |
| `DATABASE_URL` | Supabase **pooled** connection string (pgbouncer, port `6543`) | Production + Preview |
| `DIRECT_URL` | Supabase **direct** connection string (port `5432`) — used only by `prisma migrate deploy` in the production build | Production |
| `BETTER_AUTH_SECRET` | random 32+ bytes (`openssl rand -base64 32`) | Production + Preview (different values) |
| `BETTER_AUTH_URL` | the deployment's public URL | Production + Preview |
| `GITHUB_ISSUES_TOKEN` | fine-grained PAT, Issues read/write on this repo only (section 4) | Production only |

Supabase free-tier note: the database **pauses after ~1 week idle**. Wake it
(open the Supabase dashboard or hit the app) before the panel's review window
and before the live session.
