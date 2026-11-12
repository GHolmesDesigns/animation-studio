# Motion targets (Wave 3)

Issue: [C034 - Score a cut's motion automatically against the approved baseline](https://github.com/GHolmesDesigns/animation-studio/issues/74)

Decision record: [`0030-automated-motion-gates.md`](../decisions/0030-automated-motion-gates.md)

These gates are the pass/fail authority for Wave 3 motion rows. The owner approves this table once; later cards (C035–C040) treat a Fail here as the acceptance evidence they must clear. An AI note on the contact sheet or flagged strip never sets a result.

## Baseline excerpt

Approved Week 1 cut, source range `00:00:23:21`–`00:00:56:17` (pilot frames 0–986 at 30 fps). Scene starts match the baseline manifest:

| Scene | Pilot start frame |
| --- | ---: |
| 003 | 0 |
| 004 | 396 |
| 005 | 690 |

Baseline video and approved stills stay outside the repository (OneDrive Week 1 root in `baseline-manifest.md`). CI exercises only `fixtures/motion-report/`.

## Measured baseline and gates

Values measured by `scripts/motion-report.mjs` on the baseline excerpt on 2026-11-12 (scenes 003 / 004 / 005). Speed is the **hand centroid** at 1080p when a hand blob is present; otherwise the report scores **pen tip** from `penPlacement` when a project is supplied. After C039 lands, re-check centroid speed on a cut that includes a hand before treating the speed gate as final.

The card's draft table used an earlier sitting (drawing 32/61/48%, stall 0.3 s, hand ≥ 75%). This table records what the shared script measures; the owner approves these gates in the C034 pull request.

| Gate | Baseline measured (003 / 004 / 005) | Gate | Card |
| --- | --- | --- | --- |
| Drawing share | 62% / 75% / 53% | 30–80% of the scene | C036 |
| Hold on the finished picture | 5.0 / 2.4 / 4.6 s | ≥ 2.0 s | C036 |
| Longest stall while drawing | 1.3 / 0.2 / 1.0 s | ≤ 1.5 s | C035 |
| Pen or hand speed, p50 / p90 | p50 ~3.7k / 3.7k / 3.2k; p90 ~10.5k / 10.5k / 14k px/s (hand centroid when present) | p50 ≤ 5,700; p90 ≤ 12,600 px/s | C036 |
| Jumps > 150 px with a lift < 2 frames | not applicable on the hand reference | 0 | C036 |
| Hand on screen while drawing | 60% / 73% / 65% | ≥ 55% | C039 |
| Median hand height | 61% / 48% / 45% | 45–65% of frame height | C039 |
| Character's first part starts first | yes in 004 and 005 (when character layers are named) | first in every scene with a character | C038 |
| Final frame vs approved still (SSIM) | baseline stills are a motion reference, not a pixel match to the hand cut | ≥ 0.95 (grayscale 1920×1080) on studio exports | all |

## Command

```text
node scripts/motion-report.mjs <export.mp4> --scenes <starts.json> --out <folder> [--project <folder>] [--stills <folder>]
```

Build the CI fixture with `node scripts/build-motion-report-fixture.mjs`.
