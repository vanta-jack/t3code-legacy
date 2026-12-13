#!/usr/bin/env bash
# First pass of an upstream sync: replay the patch set onto a new upstream ref and verify it.
# Usage: legacy/sync.sh <upstream-ref> [patch-branch]   (run from a clean checkout of the patch branch)
# Exits 0 when every patch applied and every check passed; otherwise follow legacy/RUNBOOK.md.
set -uo pipefail
# The checkout below replaces this file, so run from a copy.
if [ -z "${LEGACY_SYNC_COPY:-}" ]; then
  copy="$(mktemp)" && cp "$0" "$copy" && LEGACY_SYNC_COPY=1 exec bash "$copy" "$@"
fi
cd "$(git rev-parse --show-toplevel)"
target="${1:?upstream ref, e.g. v0.1.17}"
patches="${2:-$(git rev-parse --abbrev-ref HEAD)}"
base="$(cat legacy/BASE)"
branch="legacy/$(echo "$target" | tr '/' '-')"
[ -z "$(git status --porcelain)" ] || { echo "working tree is not clean"; exit 2; }

git switch -c "$branch" "$target" || exit 2
failed=0
for commit in $(git rev-list --reverse "$base..$patches"); do
  subject="$(git log -1 --format=%s "$commit")"
  if git cherry-pick "$commit" >/dev/null 2>&1; then
    echo "applied   $subject"
  else
    echo "CONFLICT  $subject"
    git diff --name-only --diff-filter=U | sed 's/^/            /'
    echo "Resolve it (RUNBOOK.md, second pass), then: git cherry-pick --continue, and pick the rest by hand."
    exit 1
  fi
done
echo "$target" > legacy/BASE
git commit -qam "chore(legacy): base is now $target"

while IFS=$'\t' read -r path needle reason; do
  [ -n "$path" ] || continue
  if grep -qF -- "$needle" "$path" 2>/dev/null; then
    echo "KNOWN-BAD $path contains '$needle': $reason"; failed=1
  fi
done < legacy/known-bad.tsv

changed="$(git diff --name-only "$target" HEAD -- apps packages | tr '\n' ' ')"
vp i >/dev/null 2>&1 || { echo "FAIL      vp i"; failed=1; }
# shellcheck disable=SC2086
if vp run check $changed >/dev/null 2>&1; then echo "pass      check"; else echo "FAIL      vp run check $changed"; failed=1; fi
if (cd apps/web && vp build >/dev/null 2>&1); then echo "pass      web build"; else echo "FAIL      web build"; failed=1; fi

[ "$failed" = 0 ] && echo "First pass clean on $branch. Still required: push for the testbed workflow, then the iPad (RUNBOOK.md)."
exit "$failed"
