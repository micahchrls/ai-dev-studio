#!/usr/bin/env bash
# Apply the studio overlay to a freshly scaffolded project. Never overwrites existing files:
# CLAUDE.md gets a section appended, .claude/settings.json deny rules are merged, everything
# else is copied only if missing. Safe to re-run.
#
# Usage: apply-overlay.sh <laravel|nextjs|expo|swift> <project-dir> <project-name> "<one-line purpose>"
set -euo pipefail

STACK=${1:?stack required: laravel|nextjs|expo|swift}
DIR=${2:?project directory required}
NAME=${3:?project name required}
PURPOSE=${4:-"TODO: one-line purpose."}

TEMPLATES="$(cd "$(dirname "$0")/../../.." && pwd)/templates"
case "$STACK" in laravel|nextjs|expo|swift) ;; *) echo "Unknown stack: $STACK" >&2; exit 1 ;; esac
[ -d "$DIR" ] || { echo "Project directory not found: $DIR" >&2; exit 1; }
command -v jq >/dev/null || { echo "jq is required" >&2; exit 1; }

esc() { printf '%s' "$1" | sed -e 's/[|&\\]/\\&/g'; }
render() {
  sed -e "s|{{NAME}}|$(esc "$NAME")|g" -e "s|{{STACK}}|$(esc "$STACK")|g" \
      -e "s|{{PURPOSE}}|$(esc "$PURPOSE")|g" "$1"
}
note() { printf '  %-34s %s\n' "$1" "$2"; }

echo "Applying studio overlay ($STACK) to $DIR"

# 1. CLAUDE.md: create, or append the studio sections once.
CLAUDE_MD="$DIR/CLAUDE.md"
if [ ! -f "$CLAUDE_MD" ]; then
  { render "$TEMPLATES/common/claude-header.md"; cat "$TEMPLATES/$STACK/commands.md"; render "$TEMPLATES/common/studio-section.md"; } > "$CLAUDE_MD"
  note "CLAUDE.md" "created"
elif ! grep -q "^## Studio workflow" "$CLAUDE_MD"; then
  { printf '\n'; cat "$TEMPLATES/$STACK/commands.md"; render "$TEMPLATES/common/studio-section.md"; } >> "$CLAUDE_MD"
  note "CLAUDE.md" "existing file: studio sections appended"
else
  note "CLAUDE.md" "already has studio sections, skipped"
fi

# 2. .claude/settings.json: merge deny rules, hooks and plan-mode default into whatever the starter shipped.
SETTINGS="$DIR/.claude/settings.json"
mkdir -p "$DIR/.claude"
if [ -f "$SETTINGS" ]; then
  tmp=$(mktemp)
  jq -s '(.[0].permissions.deny // []) as $a | (.[1].permissions.deny // []) as $b
         | (.[0].hooks // {}) as $h0 | (.[1].hooks // {}) as $h1
         | (.[0] * .[1]) | .permissions.deny = ($a + $b | unique)
         | .hooks = reduce ($h0 + $h1 | keys[]) as $k ({}; .[$k] = (($h0[$k] // []) + ($h1[$k] // []) | unique))' \
     "$SETTINGS" "$TEMPLATES/common/.claude/settings.json" > "$tmp" && mv "$tmp" "$SETTINGS"
  note ".claude/settings.json" "merged deny rules, hooks, plan mode"
else
  cp "$TEMPLATES/common/.claude/settings.json" "$SETTINGS"
  note ".claude/settings.json" "created"
fi

# 2b. Hook scripts the settings point at: test guard (all stacks) and the stack's Stop checks.
copy_if_missing() {
  local src=$1 dest=$2
  if [ -e "$dest" ]; then note "${dest#"$DIR"/}" "exists, kept"; else
    mkdir -p "$(dirname "$dest")"; cp "$src" "$dest"; note "${dest#"$DIR"/}" "created"; fi
}
copy_if_missing "$TEMPLATES/common/.claude/hooks/test_guard.py" "$DIR/.claude/hooks/test_guard.py"
copy_if_missing "$TEMPLATES/$STACK/.claude/hooks/stop_checks.sh" "$DIR/.claude/hooks/stop_checks.sh"
chmod +x "$DIR/.claude/hooks/test_guard.py" "$DIR/.claude/hooks/stop_checks.sh"

# 3. GitHub files: PR template, Dependabot, CI (CI only if the starter shipped no workflows).
copy_if_missing "$TEMPLATES/common/.github/pull_request_template.md" "$DIR/.github/pull_request_template.md"
copy_if_missing "$TEMPLATES/$STACK/.github/dependabot.yml" "$DIR/.github/dependabot.yml"
if ls "$DIR"/.github/workflows/*.yml >/dev/null 2>&1; then
  note ".github/workflows/ci.yml" "starter already ships workflows, kept theirs"
else
  copy_if_missing "$TEMPLATES/$STACK/.github/workflows/ci.yml" "$DIR/.github/workflows/ci.yml"
fi

# 3b. Swift only: Xcode's template ships no .gitignore, formatter config or command-line entry point.
if [ "$STACK" = swift ]; then
  copy_if_missing "$TEMPLATES/swift/gitignore" "$DIR/.gitignore"
  copy_if_missing "$TEMPLATES/swift/swift-format.json" "$DIR/.swift-format"
  copy_if_missing "$TEMPLATES/swift/scripts/ios.sh" "$DIR/scripts/ios.sh"
  chmod +x "$DIR/scripts/ios.sh"
fi

# 4. .gitignore: keep personal Claude files out of the repo.
touch "$DIR/.gitignore"
for line in ".claude/settings.local.json" "CLAUDE.local.md"; do
  grep -qxF "$line" "$DIR/.gitignore" || { printf '%s\n' "$line" >> "$DIR/.gitignore"; note ".gitignore" "added $line"; }
done

# 5. Laravel starter fixes. Each step matches the starter's exact text and is skipped once applied,
# so re-runs are safe; if the starter changes, the step says so instead of guessing.
rewrite() { local f=$1 t; shift; t=$(mktemp); "$@" < "$f" > "$t" || { rm -f "$t"; return 1; }; cat "$t" > "$f"; rm -f "$t"; }
if [ "$STACK" = laravel ]; then
  # 5a. The starter ignores /.claude and /CLAUDE.md (Boost regenerates agent files). Track the studio's own.
  GI="$DIR/.gitignore"
  if grep -qxF '/.claude' "$GI" || grep -qxF '/CLAUDE.md' "$GI"; then
    rewrite "$GI" awk '$0 == "/.claude" { print "/.claude/*"; print "!/.claude/settings.json"; print "!/.claude/hooks/"; next }
                       $0 == "/CLAUDE.md" { next } { print }'
    note ".gitignore" "tracks CLAUDE.md, .claude/settings.json, .claude/hooks/"
  fi

  # 5b. Vite+ must not format CLAUDE.md (Boost rewrites its block there) or .claude/ (2-space JSON from jq).
  VC="$DIR/vite.config.ts"
  if [ -f "$VC" ] && ! grep -qF "'CLAUDE.md'," "$VC"; then
    if awk '/^    fmt: \{/ { f = 1 } f && /ignorePatterns: \[/ { found = 1 } END { exit !found }' "$VC"; then
      rewrite "$VC" awk '/^    fmt: \{/ { f = 1 }
        { print }
        f && /ignorePatterns: \[/ { match($0, /^ */); pad = substr($0, 1, RLENGTH) "    "
          print pad "'"'"'.claude/**'"'"',"; print pad "'"'"'CLAUDE.md'"'"',"; f = 0 }'
      note "vite.config.ts" "fmt ignores CLAUDE.md and .claude/**"
    else
      note "vite.config.ts" "no fmt.ignorePatterns found: add CLAUDE.md and .claude/** by hand"
    fi
  fi

  # 5c. PHPStan needs more than a default 128M memory_limit.
  if grep -qF '"phpstan analyse"' "$DIR/composer.json" 2>/dev/null; then
    rewrite "$DIR/composer.json" sed 's/"phpstan analyse"/"phpstan analyse --memory-limit=1G"/'
    note "composer.json" "types:check runs PHPStan with 1G memory"
  fi

  # 5d. CI: the starter pins an older PHP than the lockfile was resolved on, and composer setup migrates
  # against .env.example's database, which CI doesn't have. Use local PHP's version and in-memory SQLite.
  TY="$DIR/.github/workflows/tests.yml"
  if [ -f "$TY" ]; then
    PHPV=$(php -r 'echo PHP_MAJOR_VERSION.".".PHP_MINOR_VERSION;')
    PINNED=$(sed -nE "s/.*php-version: '([0-9.]+)'.*/\1/p" "$TY" | head -n 1)
    # Only raise the pin: a newer local PHP resolved the lock; never downgrade CI.
    if [ -n "$PINNED" ] && [ "$PINNED" != "$PHPV" ] && [ "$(printf '%s\n' "$PINNED" "$PHPV" | sort -V | tail -n 1)" = "$PHPV" ]; then
      rewrite "$TY" sed -E "s/php-version: '[0-9.]+'/php-version: '$PHPV'/"
      note ".github/workflows/tests.yml" "PHP $PHPV (matches composer.lock)"
    fi
    if ! grep -qF 'DB_CONNECTION' "$TY"; then
      if grep -qx '    runs-on: ubuntu-latest' "$TY"; then
        rewrite "$TY" awk '{ print } !done && $0 == "    runs-on: ubuntu-latest" { done = 1
          print "    env:"
          print "      # No database server in CI: setup'"'"'s migrate and the tests use in-memory SQLite."
          print "      DB_CONNECTION: sqlite"
          print "      DB_DATABASE: '"'"':memory:'"'"'" }'
        note ".github/workflows/tests.yml" "CI uses in-memory SQLite"
      else
        note ".github/workflows/tests.yml" "no runs-on line found: set DB_CONNECTION=sqlite by hand"
      fi
    fi
  fi

  # 5e. The starter's Dependabot file only watches GitHub Actions, and its CI doesn't check packages for
  # known problems. Add both from the studio's own templates.
  DB="$DIR/.github/dependabot.yml"
  if ! grep -qE 'package-ecosystem: "?composer' "$DB"; then
    if [ "$(grep -E '^[a-z]' "$DB" | tail -n 1)" = "updates:" ]; then
      { echo; awk '/package-ecosystem:/ { on = !/github-actions/ } on' "$TEMPLATES/laravel/.github/dependabot.yml"; } >> "$DB"
      note ".github/dependabot.yml" "also watches Composer and npm"
    else
      note ".github/dependabot.yml" "unknown layout: add composer and npm by hand"
    fi
  fi
  if [ -f "$TY" ] && ! grep -qF 'composer audit' "$TY"; then
    if [ "$(grep -E '^[a-z]' "$TY" | tail -n 1)" = "jobs:" ]; then
      { echo; awk '/^  audit:/ { on = 1 } on' "$TEMPLATES/laravel/.github/workflows/ci.yml"; } >> "$TY"
      note ".github/workflows/tests.yml" "audit job checks packages for known problems"
    else
      note ".github/workflows/tests.yml" "jobs isn't the last section: add the audit job by hand"
    fi
  fi

  # 5f. Boost appends its guidelines block to CLAUDE.md now that it exists (idempotent on re-runs).
  if [ -f "$DIR/artisan" ] && [ -d "$DIR/vendor/laravel/boost" ]; then
    if (cd "$DIR" && php artisan boost:update --no-discover --no-interaction >/dev/null 2>&1); then
      note "CLAUDE.md" "Boost guidelines added (boost:update)"
    else
      note "CLAUDE.md" "boost:update failed: run 'php artisan boost:update --no-discover' in the project"
    fi
  fi
fi

echo "Overlay applied."
