# 0095. Grade a scene the approved cut draws below the hand-height floor against that scene

Status: accepted (the owner approved this change by starting [C162 (#342)](https://github.com/GHolmesDesigns/animation-studio/issues/342))

Date: 2026-12-13

PRD sections affected: 16.3, AN-04

Cites [0053](0053-whole-video-hand-height-band.md), [0084](0084-approved-closing-hand-height-band.md), [0091](0091-c157-scene-005-hand-height.md) and [0094](0094-c161-flagship-explainer-studio-rerun.md). It refines decisions 0053 and 0084. It does not rewrite any recorded grade.

## Context

The approved Flagship cut draws Scene 005 with a median hand height of 33.6%, under decision 0053's 43% floor. With the approved layout, C155 measured the production scene at 41.1%. To clear the floor, C157 moved the `54-voice` artwork up 120 px, which drew it over the `52-music` row (decision 0094). The floor asked for a layout the approved cut does not have.

## Decision

1. **In a whole-video report, a scene whose uniquely matched approved segment reads below 43% is graded against that segment.** The band runs inclusively from the approved value minus 0.12 to the approved value plus 0.12, bounded to 0–1.
2. **The band replaces 43–66% for that scene, as decision 0084's does for the closing scene.** It does not widen it, so a hand much higher than the approved one fails.
3. **Decision 0084's closing-scene rule is unchanged.**
4. **Every other case keeps its gate.** An approved value of 43% or more, a missing reference, an unmatched or doubly matched still, or a missing value leaves a scene that is not the closing one on 43–66%. Reports that are not whole-video keep 45–65%.
5. **The scene's hand-height row shows the approved value and the band.**

## Consequences

- Flagship Scene 005 is graded at 21.6–45.6%. It is the only Flagship scene under the floor; the other approved scenes read 55.6–62.8%.
- The approved Brightwell cut also has two scenes under the floor: 002 at 37.5% and 003 at 40.3%. A new report would grade them at 25.5–49.5% and 28.3–52.3%. C100's Brightwell values are 51.8% and 45.6%, so **its scene 002 would fail a new report** although it passed the one decision 0071 records. Decisions 0070–0072 keep their grades.
- The layout C157 made also falls inside Scene 005's band (C161 read 42.8%). Hand height no longer pushes either way on the overlap, and no numeric gate catches it: that export's Scene 005 final frame reads SSIM 0.9656.

## Verification run

C161's project was copied, without its renders, to `Documents/Animation Studio/pilot-eval-c162/`, outside the repository. `54-voice` went back to its imported position (bounds y=765, offsetY=0); its scene file is byte-identical to C155's. The studio's move also re-times that scene's strokes (the schedule's 30 gaps, 939 ticks in all, became 95 gaps of 380 ticks), so the run keeps C161's schedule: the project differs from C161's only in that layer's position and the scene file's hash. It was exported through the studio's export route with the `hand-right-marker` hand: 1,724 frames, 1920×1080, 30 fps.

| Check | Result |
| --- | --- |
| Scene 005 median hand height | 42.2%, inside 21.6–45.6% (43–66% would fail it). C155 read 41.1%; since C159 `54-voice` has 27 hand frames instead of 34 |
| Scene 005 final frame against its still (4 px tolerance) | No missing and no extra ink (C161: 18,249 missing, 11,088 extra). SSIM 0.9996 |
| Scenes 001–004 and 006 | Each scene's report block is identical to C161's |
| All six scenes, whole-video checks | No failing row |
| Two report runs | Report, contact sheet and flagged-frame files byte-identical |

| Evidence | SHA-256 |
| --- | --- |
| `project.json` (the same after export) | `8E529948312CC16396B3F3067211967BEF2907832974925C9DCA836B7E36F674` |
| Studio export MP4 | `E5ECC2D643A6ABDBE681C9D81239FA3959CF14763E68FDD9BF7A13E85B008A96` |
| `scene-starts.json` | `E30BC0D168B480E0C53AA3B878D317526E0173FB7DB6B25B71A65246DF785610` |
| `motion-report.json` (both runs) | `23AC1A673E300DFEA0AE8C3A1AB09D206171997B73C531ECB95FEBE71CD62418` |
| `motion-report.md` (both runs) | `3EF55FD93A3487834A69E35EEB23E99FC0FC444253AC2E1C41B92A53D9967DB3` |

Owner-provided hands-on time: **not recorded**.

This run is evidence for the rule. It records no Flagship Explainer Pass or Fail in the scorecard: playback was not watched, and the Scene 004 hand and line-thickness reviews of C161 were not repeated (their frames are unchanged).
