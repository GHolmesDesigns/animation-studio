# 0105. C174 Brightwell 5:4 studio run

Status: recorded

Date: 2026-12-15

Card: [C174](https://github.com/GHolmesDesigns/animation-studio/issues/362)

## Run result

**Fail — timing stopped before export.** The studio imported all eight groups, the voiceover and the music into a 1350×1080 project at 30 fps. The owner approved omitting the two visible top-level PSD layers and using the existing C093 word timings, bound to the studio audio and capped at its end. The source files remained unchanged. See the [input manifest](../pilot/brightwell-5x4-manifest.md).

The studio's Time to narration action refused scene 002. Its message identified `lyr_24` as needing **1.72 s** with **1.72 s** available. These are the displayed, rounded values. The timing was left unchanged and no layer was wiped inside the scene. No limits, artwork, narration or code were changed to force a fit.

| Scene | Result | Evidence |
| --- | --- | --- |
| 001 | Not graded | No export was produced. |
| 002 | Fail | Studio refused the timing as described above. |
| 003–008 | Not graded | The timing action stopped before these scenes could be fitted. |
| Whole video | Not graded | No Deliver export was produced. Export format, audio, duration and motion checks remain unverified. |

The narration is 39.000813 s and the read-only reference is 48.833333 s. There is no export duration to compare. The two motion-report runs and their byte comparison could not be performed without an export. No report or export hashes are available.

## Time and review

Owner-provided hands-on time is **not recorded**. Render wait is **not recorded**, since rendering was not started. Owner review is **not yet reviewed**.

The studio project remains outside the repository. No artwork, audio, video or hand file is committed. Completing the export and grading requires a decision about the refused scene; this run records the result without changing the production to force a fit.
