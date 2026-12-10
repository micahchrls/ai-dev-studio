#!/usr/bin/env bash
# Stop hook: when code changed and is not yet committed, run the fast checks before Claude may finish.
# Exit 2 sends the failures back to Claude once; on the retry (stop_hook_active) it warns the user and lets
# Claude stop. Turns that changed nothing since the last check are skipped. Full tests stay with CLAUDE.md and CI.
input=$(cat 2>/dev/null || true)
cd "${CLAUDE_PROJECT_DIR:-.}" 2>/dev/null || exit 0
git rev-parse --git-dir >/dev/null 2>&1 || exit 0
changed=$(git status --porcelain --untracked-files=all 2>/dev/null | cut -c4- | grep -Ev "\.(md|txt)$|^intent/" || true)
[ -n "$changed" ] || exit 0
# Skip turns that changed nothing since the last check (question-only turns on a dirty tree).
state="$(git rev-parse --git-dir)/studio-stop-checks.last"
snapshot=$( { git diff HEAD; git ls-files --others --exclude-standard | while read -r f; do printf '%s ' "$f"; git hash-object "$f" 2>/dev/null; done; } | git hash-object --stdin)
[ "$(cat "$state" 2>/dev/null)" = "$snapshot" ] && exit 0
errors=$(mktemp)
fail=0
check() {   # check <label> <command...>
  local label=$1; shift
  if ! out=$("$@" 2>&1 </dev/null); then
    printf "Stop check failed: %s (%s)\n%s\n\n" "$label" "$*" "$(printf "%s\n" "$out" | tail -n 30)" >> "$errors"
    fail=1
  fi
}
[ -x vendor/bin/pint ] && check "PHP format" vendor/bin/pint --test --dirty
if [ -d node_modules ]; then
  check "TypeScript" npm run types:check --if-present --silent
  check "Frontend format and lint" npm run check --if-present --silent
fi
if [ "$fail" -eq 0 ]; then
  echo "$snapshot" > "$state"; rm -f "$errors"; exit 0
fi
if printf '%s' "$input" | grep -Eq '"stop_hook_active"[[:space:]]*:[[:space:]]*true'; then
  # Already sent back once this turn: let Claude stop, record the state, and warn the user.
  echo "$snapshot" > "$state"
  msg="Stop checks still failing; Claude stopped anyway after one retry: $(head -c 600 "$errors" | tr '\n' ' ')"
  rm -f "$errors"
  printf '{"systemMessage": %s}\n' "$(printf '%s' "$msg" | python3 -I -c 'import json,sys; print(json.dumps(sys.stdin.read()))')"
  exit 0
fi
cat "$errors" >&2; rm -f "$errors"
echo "Fix these before reporting the task done." >&2
exit 2
