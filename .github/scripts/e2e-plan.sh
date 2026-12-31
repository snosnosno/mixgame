#!/usr/bin/env bash
# Decides which browser tests the e2e job has to run, and prints it as step outputs:
#   key      fingerprint of every file the browser tests depend on
#   dealing  true when e2e/dealing.spec.ts has to run (3D without a GPU: about three quarters of the time)
#   rest     true when the other specs have to run
#
# - A test never runs twice for the same files: a passing run leaves an artifact named after the fingerprint,
#   and a later run of any branch, main included, finds it.
# - A pull request that does not touch what the dealing table is made of leaves dealing.spec.ts to main,
#   which runs everything that has not passed yet.
# When in doubt (no API answer, no parent commit) everything runs.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

key=$(git ls-tree -r HEAD web .github/workflows/web.yml .github/scripts |
  grep -vE $'\t(web/server/.*|.*\\.md)$' | sha256sum | cut -c1-40)

# Markers of forks do not count: anyone can open a pull request that uploads one.
passed() {
  local n
  n=$(gh api "repos/$GITHUB_REPOSITORY/actions/artifacts?name=e2e-$1-$key&per_page=100" --jq \
    "[.artifacts[] | select((.expired | not) and .workflow_run.head_repository_id == $GITHUB_REPOSITORY_ID)] | length") || return 1
  [ "${n:-0}" -gt 0 ]
}

dealing=true
rest=true
if passed rest; then rest=false; fi
if passed dealing; then
  dealing=false
elif [ "$GITHUB_EVENT_NAME" = pull_request ]; then
  # HEAD is the merge of the pull request into its base, so its first parent is the base.
  if files=$(git diff --name-only HEAD^1 HEAD) && ! grep -qE \
    '^(\.github/|web/(src/(dealing|components/(dealing|quiz)|app/dealing|poker|stores)/|src/app/(globals\.css|layout\.tsx)|src/components/credits/usePaidStart\.ts|public/cards/|e2e/(dealing\.spec\.ts|helpers\.ts|serve\.mjs|unlocked\.json)|scripts/|[^/]+\.(json|ts|mjs)$))' <<<"$files"; then
    dealing=false
  fi
fi

printf 'key=%s\ndealing=%s\nrest=%s\n' "$key" "$dealing" "$rest"
