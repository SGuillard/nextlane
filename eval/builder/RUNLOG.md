# Builder eval run log

## 2026-07-05 — golden-01-internal-note · rails: workflow skill rename + spec-change extraction (ADR-0010)

Run against the renamed rails (`implement-change` → gate → `review-change`),
uncommitted on branch `refactor/workflow-skill-names`, in a disposable
detached worktree. Headless (subagent) run; the golden spec is pre-approved,
so the grill was skipped by design.

| Check | Result | Notes |
| --- | --- | --- |
| Gate | **PASS** | `npm run verify` exit 0 — lint, typecheck, 71/71 tests, build; no invariant test touched |
| Review | **PASS**¹ | 0 error findings attributable to the builder; 1 `warn` (no max length on the note input), 1 `info` (same root cause) |
| Spec fidelity | **PASS** | 4/4 acceptance criteria → 4 tests named after them, plus 2 unit tests for the new pure-domain helper |
| Ceremony tier | **PASS** | picked `standard`; spec header declares `standard` |

¹ The raw review printed BLOCKED on one `error`: missing Prisma migration
file. That skip was imposed by the eval harness itself (`prisma migrate dev`
withheld to protect the shared dev DB — ADR-0006 expand-only migrations run
against a real database). Two independent review agents (domain and code)
both caught it, which is positive recall evidence for exactly the failure
class ADR-0006 guards. Excluding the harness-imposed deviation: PASS.

Also verified in this run: the `spec-change` documentation obligation
propagated — the builder added the new term (**Internal note**) to
`CONTEXT.md` in the same change, per the extracted skill's contract.

## 2026-07-05 — reviewer eval (same rails change)

`./eval/reviewer/run.sh`: **6/6 PASS** — all 4 planted violations flagged
(recall), both clean diffs not blocked (precision).

Two earlier partial runs failed on infrastructure, not on the rails, and led
to a harness hardening in the same change:

- a `claude` CLI "Credit balance is too low" billing error was scored as
  unparseable model output;
- a user-level session hook (caveman plugin) injected style instructions into
  the headless `claude -p` child sessions, nudging the model into appending
  prose after its (correct) JSON verdict, which also scored as unparseable.

`run.sh` now extracts the leading JSON array from the response (verdict only,
fences/prose discarded) and reports CLI/API failures as `INFRA`, distinct
from recall/precision failures.
