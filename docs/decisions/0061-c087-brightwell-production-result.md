# 0061. C087 Brightwell full production result is Fail

Status: proposed

Date: 2026-11-23

PRD sections affected: 15, 16

Cites decisions [0002](0002-measure-revision-before-full-production.md), [0047](0047-propose-scene-cues-and-object-words-from-the-narration.md), [0050](0050-trace-a-layer-drawn-only-in-coloured-lines.md), [0056](0056-c081-week1-clear-rerun-result.md), [0059](0059-c085-week1-fewest-wipes-result.md) and [0060](0060-skip-path-tracing-for-plan-reveals.md). It does not change 0002, 0047, 0050, 0056, 0059 or 0060. C085's Week 1 fewest-wipes Fail stays as recorded.

## Context

C087 ([#179](https://github.com/GHolmesDesigns/animation-studio/issues/179)) produces the whole Brightwell render from C086's inputs under the same gates C085 used, with final-frame SSIM against C086's stills and no reference cut. Code changes are out of scope. A refusal is handled as in C070: record where and why, keep everything, and stop.

Plan v1 (phrases only) stopped at `paths` on `01-rain` (`input.no-line-art`). A wipe probe on the same code still stopped: produce traced every layer before reveals. C089 ([#186](https://github.com/GHolmesDesigns/animation-studio/issues/186), decision 0060) then skipped path tracing for plan wipe/fade/pop. Plan v2 pins left-to-right wipes on the four layers that refuse path proposal. Run 3 completed the export on that plan.

The numbers, hashes and file paths are in the scorecard section "Wave 8 Brightwell full production (C087)". The runs are outside the repository, in `pilot-eval-c087/brightwell-full/`. Produce for run 3 used repository HEAD `113d81c` (C089 on `main` `a951f0d`, plus this card's stop record).

| Run | Plan | Outcome |
| --- | --- | --- |
| 1 | v1 (`4c1dae21…`): opening phrases only | **Stopped** at `paths`, scene 001: `01-rain` → `input.no-line-art` |
| 2 (probe) | wipe probe (`cf01f576…`): v1 plus the four plan wipes, before C089 | **Stopped** at the same place |
| 3 | v2 (`36abc220…`): v1 plus the four plan wipes, after C089 | **Exported.** Built-in report refused still naming; two external `--whole-video` reports completed. Graded Fail |

## Decision

1. **The C087 result is Fail.** Run 3 exported. There was no path refusal after C089. Three scenes fail median hand height under decision 0053 (43–66% on a whole-video report), and one word-anchored start fails under decisions 0045 and 0052:
   - **001:** median hand height 37.8% (`04-sidwalk-flowers` holds the hand at 38.1% for 94 frames).
   - **002:** median hand height 42.2% (`23-flowers` holds the hand at 36.1% for 21 frames).
   - **006:** median hand height 35.8% (`64-sidewalk` holds the hand at 28.9% for 111 frames).
   - **005 `51-logo`:** late by 20 frames (0.7 s) against word 63 "Then," (frame 585); video start 605.
2. **The rest of the Pass condition passes.**
   - **Sync.** 24 word-anchored starts are graded: 23 Pass, 1 Fail (`51-logo`). Six drawings that waited for the pen are listed and not graded. The longest wait is 2.47 s (005 `54-services`).
   - **Final-frame SSIM** is 0.992–0.998 against C086's Brightwell stills in every scene.
   - **All six whole-video checks pass.** The video has 1,173 frames, the narration's length.
   - **No reference-cut timing.** All 8 cue entries are phrase cues with `setByHand: false`. No `cueTicks`, no `cueWord`, no object `word` in the plan. No `--reference`.
3. **Plan reveals and rule wipes.** Plan v2 sets four left-to-right wipes (`01-rain`, `41-logo`, `51-logo`, `71-logo`) so decision 0060 skips path tracing on those layers. Decision 0058 proposes 12 density wipes. The pen draws 14 of 30 layers.
4. **The report repeats.** The two external `--whole-video` runs are byte-identical in `motion-report.json`, `motion-report.md`, `contact-sheet.png`, `flagged-frames.png` and `flagged-frames.json`. Only `run-stats.json` differs. Produce's own report step stopped with `still.missing` because Brightwell stills are named `brightwell-NNN.png` and the report looks for `NNN.png`; the scored reports used copies named `NNN.png` outside the repository (same pixels as C086's stills).
5. **Time (decision 0002).** Hands-on time is 35 minutes: 30 artwork preparation (C086) and 5 motion cleanup (plan v2 wipes), in `run3/time-log.json`. Render wait on run 3 is 5.89 minutes (fits 3.11, export 2.78). The two whole-video reports took about 2.40 and 2.35 minutes outside the run log. The PSD's build before intake is not included.
6. **Nothing was tuned in C087.** No code, threshold, rule or Brightwell art changed in this card. C089 is its own card. Decisions 0002, 0047, 0050, 0056, 0059 and 0060 are not changed.

## Consequences

- Decision 0002's first full-production measurement on a project the pilot had not seen is on record: Fail, with times from intake.
- C088 may revise from Bulb & Board's feedback; this Fail does not block that card's sequencing, but there is no Pass cut to send without further plan or rule work.
- Still naming for the motion report (`brightwell-NNN.png` vs `NNN.png`) is a known produce/report mismatch; this card worked around it outside the repository and does not change code.

## Not verified

- How the cut looks. Nobody has watched it. The Fail and every row are the report's.
