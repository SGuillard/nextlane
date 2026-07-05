# Heterogeneous advisory PR review

> **Amended 2026-07-04.** The review is now **advisory and non-blocking**
> (non-red): it never gates merge and is not a required status check. What
> guarantees it happens is process, not a gate — `/merge-change-pr` (named
> `/land-change` when this was written, renamed by ADR-0010) **launches it on
> every merge pass**. The original "gated on completion / merge blocked until it
> posts" mechanism is withdrawn; the sections below are updated to match.

A second AI reviewer from a **different model family** comments on every PR with
severity-tagged findings (`error` / `warn` / `info`). The findings are
**advisory** — they inform the human's merge decision, they do not auto-veto.
The review is also **non-blocking**: it is not a required status check and never
turns the PR red. What guarantees a fresh-eyes pass is `/merge-change-pr`, which
**requests the review on every merge pass** (ADR-0009).

This lands closer to ADR-0002's framing — the review is **a record, not a
guard**. ADR-0002's objection ("a post-PR reviewer that can't block is just a
record") is answered not by a gate but by *when* it runs: every merge pass goes
through it, so the record is never skipped.

## Why a second, different-family model

A model reviewing output from its own family shares **correlated blind spots**:
if Claude's training has a gap, Claude-reviewing-Claude won't catch it. A reviewer
from a different family (an OpenAI or Google model) fails differently, so it
catches what the first one structurally cannot. The value is the **diversity**,
not the specific version — treat the exact model as swappable.

This stacks with, rather than replaces, the existing review:

| Review | When | Model | Behavior |
| --- | --- | --- | --- |
| `review-change` | **pre-PR**, working-tree | Claude (same family) | **blocking** on `error` — hard guard before the PR exists |
| This ADR | **post-PR** | different family | **advisory** findings, **non-blocking**; launched on every merge pass |

Same-family gate hard-stops bad changes before they are public; the different-
family reviewer guarantees a fresh-eyes second opinion on every PR before a human
merges. Diversity where it adds most, redundancy nowhere.

## Why advisory and non-blocking, launched every merge pass

- **Advisory verdict.** An `error` finding does **not** mechanically block the
  merge; a human can merge a PR the AI flagged, with eyes open. The machine
  guarantees *a review happened*; the human owns *what to do about it*.
- **Non-blocking (non-red).** The review is **not a required status check** and
  never turns the PR red. A missing or slow review does not gate merge — the
  human's in-session approval (ADR-0009) is the gate, not the review's presence.
- **Launched on every merge pass.** `/merge-change-pr` requests the
  different-family review as its first step on every run (ADR-0009), so the
  fresh-eyes pass is never skipped. The guarantee is *process*, not a *gate*:
  the review runs every time because the workflow runs it every time, not
  because a red check forbids merging without it.
- **No tiering.** Every merge pass gets the review — including trivial fixes.
  It is cheap (Copilot code review, no model API key) and non-blocking, so the
  ADR-0002 anti-over-ceremony concern that once justified tiering no longer
  applies: an advisory pass that never blocks costs nothing to always run.

## Consequences

- A future hard-stop is still available as a one-line flip (make the workflow
  exit non-zero on an `error` finding **and** add it to required checks); today
  it is advisory and non-blocking by choice.
- No required-status-check wiring for the review: `main`'s required checks stay
  `["verify"]`. The `ai-review` workflow, if kept, is **informational only** —
  it must not report failure (see `operations.md` §3).
- Adds a cross-vendor dependency (the Copilot review, or another accepted
  reviewer) but no model API key in CI, since the workflow does not itself review.
