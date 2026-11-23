# 0062. C088 Brightwell revision did not run

Status: proposed

Date: 2026-11-23

PRD sections affected: 15, 16

Cites decisions [0002](0002-measure-revision-before-full-production.md), [0020](0020-brush-mask-reveal.md), [0031](0031-object-reveal-without-pen.md), [0045](0045-wave4-pen-waits-and-narration-pacing-reported.md), [0047](0047-propose-scene-cues-and-object-words-from-the-narration.md), [0058](0058-propose-fewest-density-wipes.md), [0060](0060-skip-path-tracing-for-plan-reveals.md) and [0061](0061-c087-brightwell-production-result.md). It does not change 0002, 0020, 0031, 0045, 0047, 0058, 0060 or 0061. C087's result, rows and time stay as recorded.

## Context

C088 ([#180](https://github.com/GHolmesDesigns/animation-studio/issues/180)) applies Bulb & Board's feedback on C087's cut with the existing workflow: a plan change and a new produce run, or a PSD change by the owner followed by intake and a new run. A change the workflow cannot make without code stops and becomes its own card. Code, a second round of feedback, and sending the cut are out of scope.

The owner passed the brief on 2026-11-23, before any change. Word for word:

> Thanks for the update. I’d like another pass on the linework and transitions. As elements draw on, the strokes look like a rough construction pass rather than finished artwork. Please refine the contours and keep the line weight consistent so each drawing feels polished when it resolves.
>
> The transitions also mix draw-on and wipe effects without a clear visual rule. In the barrel-selection section, for example, the hand is still moving across the screen while much of the artwork is already visible, so it doesn’t feel like the hand is causing the drawing.
>
> Please make the motion consistent: when an element is drawn, have the hand or stroke reveal it along a believable path; when moving between scenes, use a deliberate wipe that leads into the next image. Then let each finished scene settle before moving on.
>
> Please send a revised render when those changes are in.

C087's cut is the Fail in decision 0061. No new voiceover arrived. Scene 003 is the outline's "Choose Your Barrel", the barrel-selection section. Decision 0058 wipes `32-options` and `33-laptop` there (9.70 s needed, 3.47 s available). The pen draws `31-logo` and `34-items`.

## Decision

1. **The brief is the quote above.** No plan file was edited. No PSD was replaced. Produce was not run. There is no revised cut.
2. **Each change asked for:**

| Change | Applied | Why |
| --- | --- | --- |
| Refine the contours and keep the line weight consistent, so the drawing looks finished when it resolves | Not applied | The plan refuses an unknown field, and it has no field for contour shape or line weight. A drawn layer is revealed along traced paths, with horizontal fill sweeps for solid areas (decision 0020). The finished line weight is in the layer PNG. The owner did not supply a new PSD. This needs code: [C090](https://github.com/GHolmesDesigns/animation-studio/issues/189) (#189). |
| One motion rule: the hand reveals a drawn element along its path; a wipe is used when moving between scenes; the hand is not still moving while artwork in the scene is already visible (named on the barrel-selection section) | Not applied | The plan can set an in-scene wipe, fade, pop or draw. It cannot describe a wipe that exists only between scenes, and it has no hold field. Pinning scene 003's wiped layers to draw would refuse the fit (9.70 s needed, 3.47 s available), not produce the requested picture. Four layers still cannot be pen-drawn (`01-rain`, `41-logo`, `51-logo`, `71-logo`; decision 0060). This needs code: [C091](https://github.com/GHolmesDesigns/animation-studio/issues/190) (#190). |
| Let each finished scene settle before moving on | Not applied | The hold is whatever time the narration window has left (decision 0045 prints it and does not fail the scene). C087's holds are 2.77, 2.17, 1.83, 1.77, 1.33, 1.90, 1.37 and 0.70 s. The plan cannot lengthen them. Same card: C091 (#190). |
| Send a revised render | Not applied | The owner sends the cut. There is no revised cut to send. |

3. **No new graded rows.** Every row in the C087 scorecard section stands. The effect of each row is unchanged. The pass condition was not re-run.
4. **Time (decision 0002).** Revision hands-on is 9 minutes: the plan's reading of this brief against the plan schema and the C087 cut. Render wait is none. `log-time.mjs` was not used, because it requires a produce folder that already holds `run-log.json`, and C088 has no run. C087's `run3/time-log.json` was not appended. Re-checked SHA-256 `39D9D6D1CF5F536DE88D044CB0DD28DC6DCBFB23CD495F36E2CBFBF32313D537`. `run3/run-log.json` is still `BAA09DB1979F02E354ECFF1A7E97A9435B87257FA296D6809D154E7FFE67F85C`. `run3/report-whole-1/motion-report.json` is still `29A5691906F4CB9F5CCFD3C84968590D1BB21E4709813917A911F6240BDFC07A`.
5. **Nothing in C087 was rewritten.** Decision 0061 is unchanged. Decisions 0002, 0020, 0031, 0045, 0047, 0058 and 0060 are unchanged.

## Consequences

- Decision 0002's Brightwell revision time, beside the C087 production time, is this stop: 9 hands-on minutes, no render wait, no revised cut.
- The brief waits on C090 and C091. Re-running Brightwell is a later card. This record does not open it.
- Waiting for Bulb & Board's reply was not logged.

## Not verified

- How a revised cut would look. None was made.
