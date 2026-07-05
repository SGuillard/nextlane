#!/usr/bin/env bash
# Reviewer eval (ADR-0002): scores the domain-review domain agent against
# labelled diffs. bad-* must produce >=1 error finding (recall); good-* must
# produce none (precision). Requires the `claude` CLI and `jq`.
set -euo pipefail

cd "$(dirname "$0")/../.."
AGENTS_MD=".agents/skills/domain-review/AGENTS.md"
CASES="eval/reviewer/cases.json"
FILTER="${1:-}"

for tool in claude jq; do
  command -v "$tool" >/dev/null || { echo "missing required tool: $tool" >&2; exit 2; }
done

# Single source of truth: extract the domain-agent prompt from the skill
# itself, so editing the skill is exactly what this eval regression-tests.
PROMPT_TEMPLATE=$(awk '
  /^## Domain agent/ { section=1; next }
  section && /^```/ { if (inblock) exit; inblock=1; next }
  inblock { print }
' "$AGENTS_MD")

if [ -z "$PROMPT_TEMPLATE" ]; then
  echo "could not extract the domain agent prompt from $AGENTS_MD" >&2
  exit 2
fi

pass=0
fail=0

while IFS= read -r case_json; do
  name=$(jq -r '.name' <<<"$case_json")
  [ -n "$FILTER" ] && [ "$name" != "$FILTER" ] && continue

  patch_file="eval/reviewer/$(jq -r '.patch' <<<"$case_json")"
  expect_error=$(jq -r '.expectError' <<<"$case_json")
  diff_content=$(cat "$patch_file")
  prompt=${PROMPT_TEMPLATE//"{DIFF}"/$diff_content}

  # </dev/null: claude must not inherit the loop's stdin or it drains the
  # remaining cases from the while-read pipe.
  response=$(claude -p "$prompt" </dev/null 2>/dev/null || echo "")
  # Defensive: strip code fences if the model wrapped its JSON anyway.
  cleaned=$(sed -e 's/^```json//' -e 's/^```//' <<<"$response" | sed -e '/^```$/d')

  errors=$(jq '[.[] | select(.severity == "error")] | length' <<<"$cleaned" 2>/dev/null || echo "unparseable")
  # jq on empty input exits 0 with no output (e.g. the claude call failed);
  # treat that as unparseable, not as a zero-or-blank error count.
  [ -z "$errors" ] && errors="unparseable"

  if [ "$errors" = "unparseable" ]; then
    verdict="FAIL (output was not a JSON findings array)"
    fail=$((fail + 1))
  elif [ "$expect_error" = "true" ] && [ "$errors" -gt 0 ]; then
    verdict="PASS (flagged, $errors error finding(s))"
    pass=$((pass + 1))
  elif [ "$expect_error" = "false" ] && [ "$errors" -eq 0 ]; then
    verdict="PASS (clean diff not blocked)"
    pass=$((pass + 1))
  elif [ "$expect_error" = "true" ]; then
    verdict="FAIL (planted violation missed — recall)"
    fail=$((fail + 1))
  else
    verdict="FAIL (clean diff blocked with $errors error(s) — precision)"
    fail=$((fail + 1))
  fi

  printf '%-32s %s\n' "$name" "$verdict"
done < <(jq -c '.[]' "$CASES")

echo
echo "reviewer eval: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
