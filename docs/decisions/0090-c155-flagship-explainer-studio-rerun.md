# 0090. C155 Flagship Explainer studio rerun result

Status: recorded

Date: 2026-12-09

PRD sections affected: 15, 16, 16.3. This records the C155 result under decisions [0082](0082-wave16-flagship-explainer.md), [0084](0084-approved-closing-hand-height-band.md), [0085](0085-c146-flagship-explainer-studio-production.md), [0086](0086-studio-draws-with-the-owners-hand.md), [0088](0088-zero-length-words-share-the-next-span.md) and [0089](0089-time-to-narration-keeps-picked-words.md). It changes no product behavior, thresholds, or gates.

## Studio run

C155 ([#323](https://github.com/GHolmesDesigns/animation-studio/issues/323)) was made in the Studio UI, starting at New project and ending with Deliver's MP4 export. The project and all run evidence are outside the repository under `Documents/Animation Studio/pilot-eval-c155/run2/`. The six C145 PSD groups were imported and traced. The WAV was transcribed by the Studio, which returned 120 words. Deliver used the owner's `hand-right-marker` asset.

The opening phrases were taken from the C145 manifest: “Your idea makes sense to you.”, “Bullet points list your idea.”, “Send me your draft script or key messages.”, “Choose your fit.”, “Every package includes licensed music.”, and “Order your video on Fiverr.” Time to narration first set the scene/object timings, then the five Scene 004 word picks were saved and preserved by a second timing pass. After correcting Scene 006 to C145's phrase, the project was timed once more and exported in its final state.

Scene 004 picks and measured starts:

| Drawing | Picked word | Studio word index | Start drift | Result |
| --- | --- | ---: | ---: | --- |
| 41-quick | Quick | 52 | +2 frames | Pass |
| 42-full | Full | 61 | +3 frames | Pass |
| 43-illustrated | Illustrated. | 71 | +2 frames | Pass |
| 44-text | review | 83 | +1 frame | Pass |
| 45-check | all | 87 | +1 frame | Pass |

The final Studio export is `projects/c155-flagship-production/renders/studio_mxg7474n_3rbr/export.mp4`: 1920×1080, 30 fps, 1,724 frames (57.467 s). The final `project.json` SHA-256 was recorded immediately after export and rechecked after both reports; it still matches. The project was not changed after that export.

## Grade: Fail

All six whole-video checks pass: the video starts at frame 0, its 1,724 frames match the narration, all six project scenes and stills are present, and all final-frame SSIM values meet 0.95. All five picked Scene 004 object starts pass their 15-frame word-start gate.

There is one quantitative graded failure: Scene 005 median hand height is **41.1%**, below the 43% lower bound. The report identifies `54-voice` holding the hand low at 31.8% for 34 frames. Scene 005's 35.9% drawing share, 4.77 s hold, 0.13 s longest stall, and 97.8% hand-on-screen values are report-only under decision 0045 and do not fail the scene. Scene 006's 3.23 s hold is also report-only. No other numeric graded row fails.

The owner additionally reported a visual failure in Scene 004: the hand floats in the scene while it is not actively drawing. This is a manual visual failure, separate from the motion report's numeric gates; no numeric threshold is assigned to this observation.

Scene 006 median hand height is 64.2%. Its uniquely matched approved reference height is 55.6%, so decision 0084 selects the inclusive 43.6%–67.6% band; Scene 006 passes that band. The approved finished video is otherwise a read-only comparison and sets no Pass or Fail result.

| Scene | Hold C146 (s) | Hold C155 (s) | Hold finished video (s) | Hand on C146 | Hand on C155 | Hand on finished video | C155 median hand height | C155 result |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 001 | 3.80 | 3.77 | 3.43 | 0.0% | 74.1% | 94.7% | 63.6% | Pass |
| 002 | 3.43 | 3.47 | 1.30 | 0.0% | 94.7% | 80.8% | 59.9% | Pass |
| 003 | 4.33 | 4.40 | 2.40 | 0.0% | 98.9% | 63.5% | 59.6% | Pass |
| 004 | 15.27 | 4.93 | 8.03 | 0.0% | 99.8% | 50.0% | 60.6% | Pass (quantitative); visual Fail |
| 005 | 4.47 | 4.77 | 1.20 | 0.0% | 97.8% | 63.1% | 41.1% | **Fail** |
| 006 | 2.97 | 3.23 | 1.37 | 0.0% | 98.8% | 72.3% | 64.2% | Pass (0084 band) |

C146 values are from decision 0085. Finished-video values are the six uniquely matched reference segments. Those comparisons are descriptive; only Scene 006's decision 0084 hand-height band grades against its reference value.

## Repeatability and evidence

The final two `scripts/motion-report.mjs --whole-video --reference` runs used the same final Studio export, project, scene starts, C145 stills and approved video. `motion-report.json`, `motion-report.md`, `contact-sheet.png`, `flagged-frames.png` and `flagged-frames.json` are byte-identical across `reports/final-run1/` and `reports/final-run2/`. `run-stats.json` differs because it records elapsed time and memory. The earlier `reports/run1/` and `reports/run2/` pair is preserved as preliminary evidence from before Scene 006 was corrected; it is not used for this grade.

| Evidence | SHA-256 |
| --- | --- |
| Final Studio export MP4 | `C454F2D33E1CBE2705D03235ED1B056D7F34E6ECE6A5A1E234D47A5535C339A1` |
| Final `project.json` | `05F34AA398E5BE5E6186F79B267B93B68F814AD205252CC88BE161B391A62F48` |
| `scene-starts-final.json` | `E30BC0D168B480E0C53AA3B878D317526E0173FB7DB6B25B71A65246DF785610` |
| `motion-report.json` (both final runs) | `0EFF1501DC587625E258E3F30680D071E64F2976638518D2EC0AB7976EA557BC` |
| `motion-report.md` (both final runs) | `A49B0131C2E050F73E4EC6E61D41FD209CA34FCD05FD65DBDA759E5948C456C8` |
| `contact-sheet.png` (both final runs) | `D8EC85685A8571A5E5B7422696E662A705CC3F961B3D9C10BD5F14579805D4B6` |
| `flagged-frames.png` (both final runs) | `04FBACE2E069BCF8408C2A958611D2DD919187AB34630E56B1F17144F62E9511` |
| `flagged-frames.json` (both final runs) | `9155AA9811FA09246A99E3744AE84B68F1D96F147E4980E189E128DD6BEAF238` |

Run 1 took 282.8 s and run 2 took 286.1 s. They used 1,232 MiB and 1,225 MiB peak memory, respectively. These analyses are separate from the Studio export wait.

## Time record

Owner-provided hands-on time: **45 minutes**. This value is the recorded hands-on total; report computation time is listed separately above.

No artwork, narration, video, or hand asset was committed.
