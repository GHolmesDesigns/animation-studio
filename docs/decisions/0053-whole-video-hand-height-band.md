# 0053. A whole video grades hand height on the approved cut's own range

Status: accepted

Date: 2026-11-20

PRD sections affected: 16.3, AN-01, AN-04

Cites [C039](https://github.com/GHolmesDesigns/animation-studio/issues/79) (decision [0034](0034-drawing-hand.md), which brought in the hand, and the 45–65% row in [`motion-targets.md`](../pilot/motion-targets.md)) and decision [0045](0045-wave4-pen-waits-and-narration-pacing-reported.md). It also cites [0049](0049-c070-week1-full-production-result.md), the Week 1 result that asked for this choice. It does not change the C055 result (0046) or the C070 result (0049). Both stay as scored. It does not change the hand-file check in 0034.

## Context

C039 set the median hand-height row at 45–65% of the frame from the approved excerpt's three scenes: 61.1%, 48.1% and 45.0% (C034, re-measured with the same report on 2026-11-14). Decision 0045 kept that row graded. In a scene tied to narration words it made four pacing rows report-only, and it left hand height, speed, jumps, character-first and final-frame match as gates.

On the approved full cut the same row does not hold. C070's reference column, which is not a gate, reads 52.8%, 65.1%, 54.4%, 48.6% and 43.6%. Scenes 002 and 005 are outside 45–65%. C070 run 3 fails the row in three scenes: 003 at 42.9% (the whiteboard is wiped, so the pen stays on the arms), 006 at 75.6% (only the whiteboard is drawn, high in the frame) and 007 at 32.2% (the title words sit low; 007 has no approved counterpart).

C076 ([#159](https://github.com/GHolmesDesigns/animation-studio/issues/159)) measured four ways to grade the row, read only. The probe is `pilot-eval-c076/probe/hand-height-options.mjs`, outside the repository. Two runs wrote byte-identical output. Hand height is the report's `medianHandHeightShare`. Nothing was re-exported, and no threshold in the repository changed.

**How option 3's ink height is measured.** A pixel on a layer PNG counts as ink when its alpha is at least 128 and its luma, `(77R + 150G + 29B) >> 8`, is below 245, the report's ink limit. The PNG fills the layer's bounds, so the frame row is `bounds.y` plus the row in the PNG. Height is `(frame height − row − 0.5) / frame height`: 0 at the bottom edge and 1 at the top, the same direction as the hand row. The scene value is the median of those heights, with the report's even-count rule (the mean of the two central rows).

Which layers:

- **A production scene** (Week 1 run 3, and the C055 re-score) uses object cues whose reveal mode is `draw`. A wipe, fade or pop is not ink the pen draws.
- **The approved full cut and the approved excerpt** use every layer of that scene in the Week 1 studio art. The approved picture is hand-drawn and has no wipe list. These PNGs are the studio art of the same scene. They are not a trace of the approved video's pixels.

**The four options**

1. Keep 45–65%.
2. Widen the band to the approved full cut's measured range, 43.6% to 65.1%, and state the margin as the step out to the next whole percent. The band is **43–66%**. The current gate is already stated in whole percents. The step is 0.6 points below 43.6% and 0.9 points above 65.1%. It is fixed by those five medians, not by a Week 1 scene.
3. Pass when the hand is within the approved full cut's own widest hand-to-ink gap. That gap is **22.5%** (approved scene 001: hand 52.8%, ink 30.2%). The desk and the papers pull the pixel median down; the hand during the drawing window does not sit on that median.
4. Report-only in a scene that has word anchors, as 0045 did for pacing. A scene with no anchors, including 007 and the approved reference, still grades on 45–65%.

## Readings

Hand height is printed to one decimal, as the reports print it. Option 3's ink and gap use the same printing. **Report only** is a reading, not a pass.

Source reports, SHA-256:

| Source | File | SHA-256 |
| --- | --- | --- |
| Week 1 run 3 | `pilot-eval-c070/week1-full/run3/report/motion-report.json` | `F01C2C2D8BFDC1A046597268AAA7C3D0E78400B0E5BED4FFA3F065EAA01DE6BC` |
| Approved full cut | `pilot-eval-c070/week1-full/run3/report-whole-1/motion-report.json` (byte-identical to `report-whole-2`) | `3EF576A4A91EE4CDE9ECB9E05ACC2D867D3C1855DBE22BFA5DC6D5A532B67F56` |
| Approved excerpt | `pilot-eval-c049/reports/baseline/motion-report.json` | `D33A11AC08422428E79976BB3FED73BFC91138692068E2F1050202406F386474` |
| C055 re-score, first cut | `pilot-eval-c055-rescore/reports/first-cut/motion-report.json` (byte-identical to the second pass) | `6E1D543CDDC53D7A916AE6FA828EEE1960530040357C281506AEEEDA4DC21821` |
| C055 re-score, revised cut | `pilot-eval-c055-rescore/reports/revised-cut/motion-report.json` (byte-identical to the second pass) | `38C45739DC028E04CD54391F38C4AEEA4BBEE7C669B7FEE1FDB583A33860E510` |

The fifteen scenes are the first three groups. The C055 re-score is the third source the card names. Its two cuts agree on every hand height and, for the drawn layers, on every ink height, so it is three further rows.

| Group | Scene | Hand | Ink | Gap | 45–65% | 43–66% | Within 22.5 of ink | Narration-timed scenes report-only |
| --- | --- | ---: | ---: | ---: | --- | --- | --- | --- |
| Week 1 run 3 | 001 | 54.9% | 57.5% | 2.6% | Pass | Pass | Pass | Report only |
| Week 1 run 3 | 002 | 51.7% | 48.2% | 3.5% | Pass | Pass | Pass | Report only |
| Week 1 run 3 | 003 | 42.9% | 66.3% | 23.3% | Fail | Fail | Fail | Report only |
| Week 1 run 3 | 004 | 57.8% | 63.8% | 6.1% | Pass | Pass | Pass | Report only |
| Week 1 run 3 | 005 | 55.6% | 67.3% | 11.7% | Pass | Pass | Pass | Report only |
| Week 1 run 3 | 006 | 75.6% | 71.0% | 4.6% | Fail | Fail | Pass | Report only |
| Week 1 run 3 | 007 | 32.2% | 31.8% | 0.4% | Fail | Fail | Pass | Fail |
| Approved full cut | 001 | 52.8% | 30.2% | 22.5% | Pass | Pass | Pass | Pass |
| Approved full cut | 002 | 65.1% | 42.8% | 22.3% | Fail | Pass | Pass | Fail |
| Approved full cut | 003 | 54.4% | 62.7% | 8.3% | Pass | Pass | Pass | Pass |
| Approved full cut | 004 | 48.6% | 36.3% | 12.3% | Pass | Pass | Pass | Pass |
| Approved full cut | 005 | 43.6% | 38.5% | 5.1% | Fail | Pass | Pass | Fail |
| Approved excerpt | 003 | 61.1% | 62.7% | 1.6% | Pass | Pass | Pass | Pass |
| Approved excerpt | 004 | 48.1% | 36.3% | 11.7% | Pass | Pass | Pass | Pass |
| Approved excerpt | 005 | 45.0% | 38.5% | 6.5% | Pass | Pass | Pass | Pass |
| C055 re-score | 003 | 52.2% | 68.6% | 16.3% | Pass | Pass | Pass | Report only |
| C055 re-score | 004 | 57.8% | 63.8% | 6.1% | Pass | Pass | Pass | Report only |
| C055 re-score | 005 | 56.4% | 67.3% | 10.9% | Pass | Pass | Pass | Report only |

Scene 003's drawn ink sits at 66.3% because the head holds most of those pixels (82.0% of the frame, 173,078 pixels). The arms are low (14.3%, 55,863 pixels). The hand median is low because the pen stays on the arms. The pixel median of everything the pen draws is not.

Layer files: Week 1 `project.json` `D970DE373C61167D2616FAB67AC735709850A8A9C13B140AA11058B5ECEF9660`. C055 first cut `2DD6329A101E249D1ECE934AF6DC698E0319EF66D763D765C312E590C8424620`, revised cut `A4E12659E8009AF5ED0E7BD9DC0B85D60CCD52FC0334DB09E97AE31BE06E1578`. The approved rows use the Week 1 layers.

## Decision

1. **Choose option 2 for a whole-video report.** The median hand-height row passes from **43% to 66%** of the frame, inclusive. That is the approved full cut's own range, widened outward to the next whole percent.
2. **A report that is not a whole video keeps 45–65%.** C039's excerpt gate stays. The approved excerpt and the C055 re-score pass that gate, and they also sit inside 43–66%.
3. **Do not take option 1.** It fails approved scenes 002 and 005, which are the style this row is taken from.
4. **Do not take option 3.** A tolerance wide enough to accept the approved cut is 22.5%. Inside that, Week 1 scenes 006 and 007 pass and scene 003 fails by less than a point past the widest approved gap. The approved hand is not that close to the median of the studio layers, so the gap is not the line the approved heights draw.
5. **Do not take option 4.** Decision 0045 left this row graded on purpose. Making it report-only would stop 003 and 006 from counting, and the approved reference, which has no word anchors, would still fail 002 and 005.
6. **No code, threshold or rule changes in this card.** The build card applies §1 to a `--whole-video` report. Built by C079 ([#166](https://github.com/GHolmesDesigns/animation-studio/issues/166)): a `--whole-video` report grades 43–66%, and a report that is not a whole video still grades 45–65%.

## Consequences

- **The approved full cut would pass the row** in all five matched scenes. Today 002 (65.1%) and 005 (43.6%) would fail 45–65%. That reference column stays reference only. This record does not rescore it.
- **Week 1 run 3 would still fail the row in 003 (42.9%), 006 (75.6%) and 007 (32.2%).** All three are outside 43–66%, as they are outside the approved range before the whole-percent step. This choice does not make that run pass. C070's Fail stands.
- **C055 stays Pass.** Its three scenes are inside both bands. This record does not rescore it.
- **The hand PNG's own 45–65% intake check is unchanged** (decision 0034). This record is about where the hand sits in a scene, not about the hand file.

## Not verified

- How a hand at 43% or at 66% looks. The readings are the reports and the layer pixels.
- The approved video's ink is not the studio layers. The 22.5% gap on approved scene 001 is that difference, measured as stated above.
