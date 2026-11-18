# 0040. C055 Wave 4 sync result is Fail

Status: accepted (owner sign-off 2026-11-18)

Date: 2026-11-15

PRD sections affected: TL-04, AN-06

Cites decisions 0029 and 0037. This result is separate from the C029 matched-revision Pass and the Wave 3 motion Pass.

The re-run after C057 to C060 is recorded in [0044](0044-c055-wave4-sync-rerun-fail.md) (accepted 2026-11-18), which supersedes this record as the current C055 result. This record stays as the history of the first run.

Decision [0041](0041-c056-wave4-sync-conflict-policy.md) (accepted 2026-11-15) selects the conflict policy that follows from this stop and assigns the work to [C057](https://github.com/GHolmesDesigns/animation-studio/issues/120) and [C058](https://github.com/GHolmesDesigns/animation-studio/issues/121). It does not change the result recorded here.

## Context

C055 used the C052 local Whisper transcript and the C051 word-timing import on copies of the C048 first and revised projects. The nearest-word table is recorded in `docs/pilot/comparison-scorecard.md`.

The runner set the nearest-word anchors on the first-cut copy, then ran the paced fit scene by scene. It stopped at scene 003, before project save, export, and report generation. The revised-cut copy was never reached.

- In scene 003, the nearest word for `02-head`, `04-torso`, `10-chair-desk`, and `07-laptop` is the same frame. The paced fit returned one error, for the first pair it checked: the head needs 1.01 seconds before the torso anchor and none is available (`anchor.too-short`).
- In scene 004, setting the `20-whiteboard` anchor was refused at anchor time (`anchor.past-window`), because its wipe ends 0.04 seconds past the first cut's scene window.
- The paced fit for scenes 004 and 005 never ran. Scene 004 also ties three objects to one word (frame 418) and scene 005 ties seven (frame 754). Whether the fit accepts those ties is unknown, so the two conflicts above are the ones found before the stop, not a full count.

Separately, twelve of the 24 gated rows have a nearest-word gap above the 15-frame (0.5 s at 30 fps) gate in `docs/pilot/sync-targets.md`. Those rows could not Pass against the approved start even if every anchor were met. The rows are listed in the scorecard section and in decision 0041. They are candidate gaps, not measured post-anchor starts.

## Decision

1. The Wave 4 sync result for C055 is **Fail**. No C055 re-exported cut or motion/object-start report is claimed.
2. For this run, the nearest-word mapping, the 15-frame tolerance, the reveal modes, and the numbered draw order stay unchanged. Decision 0041 later approves what follows: compare actual starts with the selected word start at the same 15-frame tolerance (C057), allow tied objects to start together, and fit anchored reveals inside the scene window (C058).
3. The C029 matched-revision Pass (decision 0029) and the Wave 3 motion Pass (decision 0037) remain valid results for their own runs. They are not evidence that C055 passed.

## Consequences

- The C055 report-hash repeatability and final-frame SSIM acceptance checks remain unverified because no re-exports were produced.
- This result does not close Wave 4. Re-run C055 after C057 and C058 land, under the policy in decision 0041. Expect further conflicts from the scene 004 and 005 ties when the fit first runs on those scenes.
