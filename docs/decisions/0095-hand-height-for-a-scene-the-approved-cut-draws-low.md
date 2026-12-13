# 0095. Lower the hand-height floor for a scene the approved cut draws below it

Status: accepted (the owner approved this change by starting [C162 (#342)](https://github.com/GHolmesDesigns/animation-studio/issues/342), and on 2026-12-13 chose to lower only the minimum and keep the 66% maximum)

Date: 2026-12-13

PRD sections affected: 16.3, AN-04

Cites [0053](0053-whole-video-hand-height-band.md), [0084](0084-approved-closing-hand-height-band.md), [0091](0091-c157-scene-005-hand-height.md) and [0094](0094-c161-flagship-explainer-studio-rerun.md). It refines decision 0053. It does not change decision 0084 or rewrite any recorded grade.

## Context

The approved Flagship cut draws Scene 005 with a median hand height of 33.6%, under decision 0053's 43% floor. With the approved layout, C155 measured the production scene at 41.1%. To clear the floor, C157 moved the `54-voice` artwork up 120 px, which drew it over the `52-music` row (decision 0094). The floor asked for a layout the approved cut does not have.

## Decision

1. **In a whole-video report, a scene that is not the closing one, whose uniquely matched approved segment reads below 43%, has its minimum lowered.** The minimum becomes the approved value minus 0.12, not below 0. The maximum stays 66%. Both edges are inclusive.
2. **Decision 0084's closing-scene rule is unchanged.** The closing scene keeps the approved value ±0.12, including when that value is below 43%.
3. **Every other case keeps its gate.** An approved value of 43% or more, a missing reference, an unmatched or doubly matched still, or a missing value leaves a scene that is not the closing one on 43–66%. Reports that are not whole-video keep 45–65%.
4. **The scene's hand-height row shows the approved value and the band.**

The other option was to replace 43–66% with the approved value ±0.12, as decision 0084 does. The owner did not take it: it would have failed the accepted Brightwell cut's scene 002, which reads 51.8% where the approved scene reads 37.5%.

## Consequences

- Flagship Scene 005 is graded at 21.6–66%. It is the only Flagship scene under the floor; the other approved scenes read 55.6–62.8%.
- No hand height that 43–66% passes can now fail; the change only admits lower ones. The approved Brightwell cut's scenes 002 (37.5%) and 003 (40.3%) get 25.5–66% and 28.3–66%, and C100's 51.8% and 45.6% pass.
- A low approved scene does not pull the maximum down, so a hand well above the approved one passes. The layout C157 made passes too (C161 read 42.8%), and no numeric gate catches its overlap: that export's Scene 005 final frame reads SSIM 0.9656.

## Verification run

C161's project was copied, without its renders, to `Documents/Animation Studio/pilot-eval-c162/`, outside the repository. `54-voice` went back to its imported position (bounds y=765, offsetY=0); its scene file is byte-identical to C155's. The studio's move also re-times that scene's strokes (the schedule's 30 gaps, 939 ticks in all, became 95 gaps of 380 ticks), so the run keeps C161's schedule: the project differs from C161's only in that layer's position and the scene file's hash. It was exported through the studio's export route with the `hand-right-marker` hand: 1,724 frames, 1920×1080, 30 fps.

| Check | Result |
| --- | --- |
| Scene 005 median hand height | 42.2%, inside 21.6–66% (43–66% would fail it). C155 read 41.1%; since C159 `54-voice` has 27 hand frames instead of 34 |
| Scene 005 final frame against its still (4 px tolerance) | No missing and no extra ink (C161: 18,249 missing, 11,088 extra). SSIM 0.9996 |
| Scenes 001–004 and 006 | Each scene's report block is identical to C161's |
| All six scenes, whole-video checks | No failing row |
| Two report runs | Report, contact sheet and flagged-frame files byte-identical |

| Evidence | SHA-256 |
| --- | --- |
| `project.json` (the same after export) | `8E529948312CC16396B3F3067211967BEF2907832974925C9DCA836B7E36F674` |
| Studio export MP4 | `E5ECC2D643A6ABDBE681C9D81239FA3959CF14763E68FDD9BF7A13E85B008A96` |
| `scene-starts.json` | `E30BC0D168B480E0C53AA3B878D317526E0173FB7DB6B25B71A65246DF785610` |
| `motion-report.json` (both runs) | `842380954F352254524021A2D2D97BFA4018C6D8EF764A50D4A75D2CFC750320` |
| `motion-report.md` (both runs) | `9BF29BEDCA36839098F59E3F8199788DEB5572E1CEC74A0BBBA5BADA1FCCC96D` |

Owner-provided hands-on time: **not recorded**.

The report was run on this export with the rule above. This run is evidence for the rule. It records no Flagship Explainer Pass or Fail in the scorecard: playback was not watched, and the Scene 004 hand and line-thickness reviews of C161 were not repeated (their frames are unchanged).
