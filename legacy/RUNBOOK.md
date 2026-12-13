# iPad legacy patch set

This repository is upstream [T3 Code](https://github.com/pingdotgg/t3code) plus a small patch set
that keeps the web client usable on an iPad 5th Gen (A9, 2 GB, iPadOS 16.7, Safari 16.6). It is a
client only; the server runs elsewhere. Everything outside this folder and the commits listed by
`git log $(cat legacy/BASE)..HEAD` is upstream's and should stay untouched.

`legacy/BASE` names the upstream ref the patches currently sit on.

## Patches

Each patch is one commit. When one no longer applies, re-implement its intent against the new code
and check it the way the table says; the old diff is a guide, not the goal.

| Patch                   | Intent                                                                                                                    | Must stay true                                                                                 | Check                                                                 |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Collapsed-sidebar crash | Safari 16 kills the page at startup with the sidebar collapsed when `dropdown-glass` uses CSS relative colour syntax.     | No `oklch(from …)` in `apps/web/src/index.css`; menus keep their blur.                         | `known-bad.tsv`; on the iPad, collapse the sidebar and reload.        |
| Settings and sidebar    | Settings tabs acknowledge a tap at once; the left sidebar slides with a transform instead of animating layout properties. | Same duration and easing as upstream; reversing mid-slide continues from the current position. | Toggle with panel animations at 400 ms; switch settings tabs quickly. |
| Settings search         | The typed letter appears before the result list is rebuilt.                                                               | Same results and order as upstream.                                                            | Type one letter in settings search.                                   |
| Right panel             | Slides with transforms; the chat lays out once per toggle.                                                                | Panel content stays pinned to the right edge; the panel covers the composer while it moves.    | Open, close, reverse mid-slide.                                       |
| Terminal drawer         | Slides with a transform; the chat lays out once per toggle.                                                               | The terminal keeps its size during the slide.                                                  | Open, close, reverse mid-slide.                                       |

Animations are never removed to gain speed. Panel animations are a duration slider under Settings →
Appearance → Interface → Advanced; 0 ms is off.

## Syncing to a new upstream release

1. **First pass.** From a clean checkout of the current patch branch:
   `git fetch origin --tags && legacy/sync.sh <new-tag>`. It creates `legacy/<new-tag>`, replays the
   patches, moves `BASE`, checks `known-bad.tsv`, and runs the changed-file check and the web build.
   Exit 0 means no hand work was needed.
2. **Second pass, only for what failed.**
   - _Conflict:_ read the upstream change to the conflicting file first. If upstream solved the same
     problem, drop the patch. Otherwise re-implement the intent from the table.
   - _Known-bad hit:_ upstream reintroduced something on the list. Remove it again in the patch that
     owns it.
   - _Check or build failure:_ fix it in the patch that caused it, not in a new commit on top.
3. **Stand-in testbed.** Pushing the branch runs `.github/workflows/legacy-ipad5.yml`, which loads the
   build in [ipad5-testbed](https://github.com/vanta-jack/ipad5-testbed), a separate repository this
   one only calls. Its `docs/COVERAGE.md` says what a pass means: it catches layout and Safari 16.4
   breakage and pages that fail to draw, and it missed the collapsed-sidebar crash.
4. **The iPad** is the last check: pair, start with the sidebar collapsed, and walk the Check column.
5. **Feed back.** Anything done by hand in step 2 goes back into the patch commits, this table, and
   `known-bad.tsv`, so the next first pass already expects it.

## When a new upstream release dies on the iPad

Safari kills the page without a JavaScript error, so nothing in the app can report it. Bisect
upstream instead: build the web client at commits between the last good and first bad ref, load each
on the iPad for 20 seconds with the saved state that triggers the crash, and record which survive.
Saved state matters: the first crash only happened with the sidebar stored as collapsed. Neither Linux WebKit
nor the testbed reproduced it. Add the offending construct to `known-bad.tsv` with the upstream commit.

## Not here

The shelved native IPA attempt is on the `archive/ipados16-ipa` branch. It is not maintained.
