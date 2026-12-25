#!/usr/bin/env bash
# The one way to lint, format, build and test this app. CI, the Stop hook and people all use it.
set -euo pipefail
cd "$(dirname "$0")/.."

swift_files() { git ls-files -co --exclude-standard -z -- '*.swift' | while IFS= read -r -d '' f; do [ -f "$f" ] && printf '%s\0' "$f"; done; true; }

xcode() {   # xcode <destination> <xcodebuild arguments...>
  local project scheme destination=$1; shift
  project=$(find . -maxdepth 1 -name '*.xcodeproj' | head -n 1)
  [ -n "$project" ] || { echo "No .xcodeproj in $PWD" >&2; exit 1; }
  scheme=${SCHEME:-$(basename "$project" .xcodeproj)}
  xcodebuild -project "$project" -scheme "$scheme" -destination "$destination" CODE_SIGNING_ALLOWED=NO "$@"
}

case "${1:-}" in
  lint)   swift_files | xargs -0 swift format lint --strict --parallel ;;
  format) swift_files | xargs -0 swift format --in-place --parallel ;;
  build)  xcode 'generic/platform=iOS Simulator' ARCHS=arm64 -quiet build ;;
  test)
    # The last iPhone listed runs the newest installed iOS.
    id=$(xcrun simctl list devices available | grep 'iPhone' | grep -oE '[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}' | tail -n 1 || true)
    [ -n "$id" ] || { echo "No iPhone simulator. Install one in Xcode > Settings > Components." >&2; exit 1; }
    xcode "id=$id" test ;;
  *) echo "Usage: scripts/ios.sh lint|format|build|test" >&2; exit 64 ;;
esac
