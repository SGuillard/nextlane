#!/usr/bin/env bash
# Reviewer eval (ADR-0002): scores the review-change domain agent against
# labelled diffs. bad-* must produce >=1 error finding (recall); good-* must
# produce none (precision). Requires the `claude` CLI and `jq`.
set -euo pipefail

cd "$(dirname "$0")/../.."
AGENTS_MD=".agents/skills/review-change/AGENTS.md"
CASES="eval/reviewer/cases.json"
FILTER="${1:-}"

for tool in claude jq python3; do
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
infra=0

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

  # Extract the leading JSON array and discard anything around it (code
  # fences, or prose a session hook nudged the model into appending) —
  # only the findings array is the verdict.
  # Try every "[" position, not just the first: preamble prose may itself
  # contain brackets ("[INFO]", markdown links) before the real array. The
  # trailing "|| true" keeps one bad case from aborting the whole run under
  # set -e.
  cleaned=$(python3 -c '
import json, sys
try:
    s = sys.stdin.read()
    d = json.JSONDecoder()
    i = s.find("[")
    while i >= 0:
        try:
            obj, _ = d.raw_decode(s[i:])
            # Only a findings-shaped array counts (empty, or objects
            # carrying severity) — a stray JSON array in prose must not
            # shadow the verdict.
            if isinstance(obj, list) and (
                not obj
                or all(isinstance(x, dict) and "severity" in x for x in obj)
            ):
                print(json.dumps(obj))
                break
        except ValueError:
            pass
        i = s.find("[", i + 1)
except Exception:
    pass
' <<<"$response" || true)

  # No JSON array at all + an error phrase in the raw output = infrastructure
  # failure (billing, auth, rate limit), not a reviewer verdict. Checked only
  # after extraction fails, so a legitimate finding whose text merely mentions
  # e.g. "rate limit" can never be misclassified as INFRA. The printed line is
  # untrusted model/CLI output — strip control characters before echoing.
  if [ -z "$cleaned" ] && grep -qiE "credit balance|api error|rate limit|not logged in" <<<"$response"; then
    first_line=$(head -1 <<<"$response" | LC_ALL=C tr -cd '[:print:]')
    verdict="INFRA (claude CLI error: $first_line)"
    infra=$((infra + 1))
    printf '%-32s %s\n' "$name" "$verdict"
    continue
  fi

  errors=$(jq '[.[] | select(.severity == "error")] | length' <<<"$cleaned" 2>/dev/null || echo "unparseable")
  # Empty extraction (no JSON array in the output) must read as unparseable,
  # not as a zero-or-blank error count.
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
echo "reviewer eval: $pass passed, $fail failed, $infra infra"
[ "$fail" -eq 0 ] && [ "$infra" -eq 0 ]
