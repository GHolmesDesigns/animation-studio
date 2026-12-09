# 0092. C158 Flagship Explainer studio rerun result

Status: recorded

Date: 2026-12-09

Card: [C158 - Rerun the Flagship Explainer after hand fixes](https://github.com/GHolmesDesigns/animation-studio/issues/333).

This records the C158 studio rerun after C156 and C157. It changes no product behavior, thresholds, or gates. C157's corrected editable project was copied to an external run folder; C155's source and evidence remain unchanged.

## Studio run

The new Studio export was made from `projects/c157-flagship-production` in Deliver with the owner's `hand-right-marker` hand and the approved C145 inputs. The six scene word picks and narration timings were preserved. The export is 1920×1080 at 30 fps, 1,724 frames (57.467 s), matching the narration's 1,724 frames. Its project SHA-256 was recorded immediately after export; the project was not changed afterward.

The project and all run artifacts are outside the repository under `Documents/Animation Studio/pilot-eval-c158/`. The copied C157 project and run outputs are under `projects/c157-flagship-production/` and `reports/final-run1/`, `reports/final-run2/`.

## Grade: Fail (manual visual criterion)

All six scenes pass their numeric graded rows. The whole-video result is Pass: frame 0 starts the video, the 1,724 frames match narration, the six project scenes and stills are present, and each final frame reaches SSIM 0.95. All five picked Scene 004 object starts pass the 15-frame word-start gate. Scene 005 meets the 43% minimum. Scene 006's 64.2% median hand height is inside decision 0084's inclusive 43.6%–67.6% band for its 55.6% approved reference.

The manual Scene 004 criterion fails. In the Studio Animate preview, the hand is absent at frame 658, appears at frames 659–662 before the first active stroke at frame 663, and is therefore visible during a non-drawing interval. The hand is visible on the last active drawing frame inspected (1161) and absent at frame 1162 and through the remaining Scene 004 hold to frame 1272. This is a four-frame (0.13 s) inactive lead-in. The visual result is separate from the passing numeric report gates. No timing or artwork was changed because fixing an as-run result is out of scope for C158.

| Scene | Drawing share* | Hold (s)* | Longest stall (s)* | Hand on screen* | Speed p50 / p90 | Jumps >150 px, lift <2 frames | Median hand height | Final-frame SSIM | Numeric scene grade |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 001 | 31.7% | 3.77 | 0.37 | 74.1% | 1208 / 1660 | 0 | 63.6% | 0.9995 | Pass |
| 002 | 38.1% | 3.47 | 0.10 | 94.7% | 3608 / 5688 | 0 | 59.9% | 0.9990 | Pass |
| 003 | 36.6% | 4.40 | 0.10 | 98.9% | 2498 / 5674 | 0 | 59.6% | 0.9996 | Pass |
| 004 | 69.0% | 4.93 | 0.87 | 99.8% | 251 / 2443 | 0 | 60.6% | 0.9993 | Pass (numeric); Fail (manual visual) |
| 005 | 37.1% | 4.67 | 0.10 | 97.9% | 3724 / 5688 | 0 | 43.1% | 0.9656 | Pass |
| 006 | 42.5% | 3.23 | 0.23 | 98.8% | 1828 / 5614 | 0 | 64.2% (0084 band) | 0.9990 | Pass |

* Under decision 0045, drawing share, hold, stall, and hand-on-screen are report-only for these narration-tied scenes; none can fail a scene. Every listed speed, jump, median-height, final-frame, and applicable word-start graded row passes. Scene 004's visual exception is the only failure recorded for C158.

The report matched six of the seven approved-video segments to the six C145 stills. Segment 6 (frames 1765–1773) remains unmatched because the reference clears before a steady picture; it is not a production scene or a gate. Scene 006 alone uses the reference for grading under decision 0084.

Scene 004's five picked starts are: `41-quick` +2 frames, `42-full` +3, `43-illustrated` +2, `44-text` +1, and `45-check` +1; all pass. The report lists pen waits separately under decision 0045; waits do not fail object starts.

## Repeatability and evidence

Both `scripts/motion-report.mjs --whole-video --reference` runs used the same post-export project, export, scene starts, C145 stills, and approved finished video. Whole-video checks pass in both reports. The report JSON, report Markdown, contact sheet, flagged-frames image, and flagged-frames JSON are byte-identical; only `run-stats.json` varies with elapsed time and memory.

| Evidence | SHA-256 |
| --- | --- |
| Post-export C158 `project.json` | `2C39705325DCC51059199D8A0F65B49DF31B2991AA2FF029BE605FB8F3FCC60F` |
| Fresh C158 Studio export MP4 | `EE3222258A05BA7BAEED9E50D8E6AAE30B083E9E81F49D736F9D45B749CF06BD` |
| `scene-starts.json` | `E30BC0D168B480E0C53AA3B878D317526E0173FB7DB6B25B71A65246DF785610` |
| `motion-report.json` (both runs) | `18F6CE17532900E622210B1FF3C12CEE22C27A21409D8552AEF1A91A89981614` |
| `motion-report.md` (both runs) | `87EFFAA7C19A56149A94C1491EAC3143486D8E91F2208ACD71C95F3DE19048F8` |
| `contact-sheet.png` (both runs) | `21A0D9AF7F01F37ECB31985DF70D4A1098896744A3B2F1657A0E19B8EA4EE0EC` |
| `flagged-frames.png` (both runs) | `225D33CCB4FC43D8D2BD039EC0605B3A9DEBD4BD2E87FCBC178F4EEB7D9B1379` |
| `flagged-frames.json` (both runs) | `A558AE580991FF29E23BC746513A6F28FE9F2650AC1F5C591312CAF62AD8D16F` |

Run 1 took 301.297 s (1,280,012,288 peak RSS bytes); run 2 took 304.318 s (1,279,586,304 peak RSS bytes). Report computation is separate from hands-on time.

The C155 source project, export, and final report remain unchanged: `project.json` SHA-256 `05F34AA398E5BE5E6186F79B267B93B68F814AD205252CC88BE161B391A62F48`; export SHA-256 `C454F2D33E1CBE2705D03235ED1B056D7F34E6ECE6A5A1E234D47A5535C339A1`; `motion-report.json` SHA-256 `0EFF1501DC587625E258E3F30680D071E64F2976638518D2EC0AB7976EA557BC`.

Owner-provided C158 hands-on time: **45 minutes**. No artwork, narration, video, or hand asset was committed.
