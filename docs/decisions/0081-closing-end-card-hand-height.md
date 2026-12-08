# 0081. How a closing end card's hand height is graded

Status: accepted (the owner chose option (c) and a ±12 percentage-point margin on 2026-12-08)

Date: 2026-12-08

PRD sections affected: 16.3, AN-04

Cites decisions [0053](0053-whole-video-hand-height-band.md), [0056](0056-c081-week1-clear-rerun-result.md), [0070](0070-c099-brightwell-word-cue-result.md), [0071](0071-measure-drawing-after-scene-wipe.md), [0072](0072-c099-cut-accepted-timing-controls-later.md) and [0080](0080-wave16-week2-in-the-studio.md). It does not edit them. Decisions 0070, 0071 and 0072 keep the grades they record.

## Context

Decision 0053 grades median hand height on a whole-video report from 43% to 66% of the frame. Decision 0071 measured C099's Brightwell cut with the report that ignores an incoming scene wipe. Scene 008, the closing end card, reads 69.4%, outside that band, so the graded result is Fail. Decision 0072 accepts that cut for this stage. The Fail stays.

C144 ([#281](https://github.com/GHolmesDesigns/animation-studio/issues/281)) measured the closing scene of three cuts and asked the owner which rule to use. The owner chose option (c), with a ±12 percentage-point margin. The implementation is tracked in [C149 (#315)](https://github.com/GHolmesDesigns/animation-studio/issues/315).

## Readings

Hand height is the report's `medianHandHeightShare`, printed to one decimal, as the reports print it. The hand mask is the one C034 uses. `analyzeFrame` builds a skin-colored mask, keeps the dilated mask out of the ink count, and takes height from the undilated blob (`src/motion-report/video-metrics.js`, `HAND_MASK_MARGIN_PX` 24). The scene value is the median of those heights over the drawing window.

The probe is `Documents/Animation Studio/pilot-eval-c144/probe/read-closing-hand-height.mjs`, outside the repository. It only reads. It writes nothing.

| Cut | Closing scene | Median hand height | How this card read it |
| --- | --- | ---: | --- |
| C099 Brightwell, under the C100 report | 008 | **69.4%** (0.694444), Fail on 43–66% | `pilot-eval-c100/report-1/motion-report.json`, byte-identical to `report-2`. SHA-256 `25E8648886A13160A16EBD1D7BF8CB60A3531D587A7169A23FE1C99CC91A864A` |
| Approved Brightwell cut `B149F246…` | 008 | **58.1%** (0.580556) | The same report's reference block, measured with that hand mask. Reference only. It sets no Pass or Fail |
| C081 Week 1, last scene | 007 | **59.2%**, inside 43–66%, as decision 0056 records it | The cut and its report are not on this machine. This card did not recompute them |

Hashes checked by the probe:

| File | SHA-256 | On this machine |
| --- | --- | --- |
| `pilot-eval-c099/run1/brightwell_full.mp4` | `ABE6C497694EED748D1841B247EBA3811038ECA81934B70F15587AA65859E67E` | Present. Matches the C099 scorecard |
| `Assets/Brightwell/16x9 - Brightwell Rainbarrels_video_1080-approved.mp4` | `B149F246219C4605EED05231EEAA8313174A1D1DE7C72B90B2CA2849E47BA78E` | Present. Matches the report's `reference.sha256` and the manifest |
| `pilot-eval-c081/week1-rerun/run1/week1_full.mp4` | `7B73F362C110A9E7640FDB28BBC4F6DB52A3524A22B1EB6CA0996BB75CE17717` | Missing |
| `pilot-eval-c081/week1-rerun/run1/report-whole-1/motion-report.json` | `3CADFDE4BFCCA900BE8FF5379BF534DF14CF0E776DADBE770B13B96893579C9E` | Missing |

The approved closing scene starts at reference frame 1163. C099 scene 008 is frames 1047–1173. Its opening object, `81-logo`, is tied to word 112, "Visit". Scene 008 has narration words, and it is the last scene. Week 1 scene 007 has no narration words (decision 0048), and it is the last scene.

In the C100 report the only failing gate is scene 008 median hand height. Scenes 001–007 pass that row at 46.7%, 51.8%, 45.6%, 51.9%, 62.1%, 48.3% and 62.2%. The whole-video checks pass. The report's note on the Fail is `82-cta holds the hand high (66.3%, 38 frames)`. The same scene's `81-logo` is 89.3% over 34 frames. The scene median is 69.4%.

The unrounded shares differ by 0.113888. The report prints them as 69.4% and 58.1%.

## Options

The owner chose option (c). The other two options remain documented below as alternatives and were not selected.

**(a) Keep the band, so 008 stays Fail.** Scene 008 stays 69.4% against 43–66%, and C099's graded result stays Fail. That is the result decision 0071 already records. No code change follows from (a).

**(b) Grade a closing scene with no narration words, or the last scene, as report-only for hand height.** Scene 008 is the last scene, so its hand height would be report-only. The 69.4% would not fail the cut. No other graded row fails in the C100 report, so the graded result would be Pass. Scene 008 does have narration words ("Visit"), so the "no narration words" clause alone would leave it graded. The "last scene" clause is what would cover it. Week 1 scene 007 would be covered by both clauses. Its recorded 59.2% already passes, so that Pass would not move. (b) needs a report change. The follow-up card is filed after the owner picks (b). It is not built here.

**(c) Give closing scenes a band from the approved cut's value ± a margin.** The owner chose **±12 percentage points (recommended; includes 69.4%)**. The approved closing scene is 58.0556%, so the inclusive band is 46.0556%–70.0556%. C099 scene 008 at 69.4444% is inside the band and passes this hand-height row. The code change is tracked in [C149 (#315)](https://github.com/GHolmesDesigns/animation-studio/issues/315).

## Decision

1. **The owner chose option (c).** Their exact words were: “Implement C”. The margin they chose was: “±12 percentage points (recommended; includes 69.4%)”.

2. **The production's closing-scene band uses its approved match.** It is the uniquely matched approved closing scene's median hand-height value ±12 percentage points, inclusive and bounded to 0–100%. If the reference, unique match, or finite reference value is unavailable, the existing whole-video band remains in force. The hand-height band and approved reference value are reported.

3. **The follow-up is filed.** C149 ([#315](https://github.com/GHolmesDesigns/animation-studio/issues/315)) implements this rule.

4. **Earlier grades stay as written.** Decision 0070's Pass, decision 0071's Fail, and decision 0072's acceptance are unchanged. This record does not rescore them.
## Consequences

- The code implementation is C149 (#315). Decision 0082 replaced the Wave 16 production target, but does not alter this hand-height choice.
- The probe stays outside the repository, at `Documents/Animation Studio/pilot-eval-c144/probe/read-closing-hand-height.mjs`.

## Not verified

- C081 scene 007 was not recomputed. The files named above are absent, so 59.2% is the figure decision 0056 records.
- How either closing scene looks in motion.
- Whether Bulb & Board would accept the C099 cut.
