# 0094. C161 Flagship Explainer studio rerun result

Status: recorded

Date: 2026-12-13

Card: [C161 - Rerun the Flagship Explainer after the speech-wait and line-thickness fixes](https://github.com/GHolmesDesigns/animation-studio/issues/340).

This records the C161 studio rerun after C159 and C160. It changes no product behavior, thresholds, or gates.

## Studio run

C158's project was copied, without its old renders, to an external run folder, opened in the studio on `main` at `9c4dc2d`, and exported from Deliver with the owner's `hand-right-marker` hand. The hand files match the ones frozen into C158's export. The six scene word picks and narration timings were preserved, and `project.json` was not changed by the export or afterward. The approved stills, narration WAV and finished video match the hashes in [the Flagship manifest](../pilot/flagship-full-manifest.md).

The export is 1920×1080 at 30 fps, 1,724 frames (57.467 s), matching the narration's 1,724 frames.

## Grade: Fail

Two things fail, both in Scene 005.

1. **Numeric: median hand height is 42.8%, below the 43% lower bound** (decision 0053). C158 read 43.1%. Since C159 the hand stays hidden through the wait before `54-voice`, so that drawing has 27 hand frames instead of 34 (and `51-frame` 21 instead of 22). The report names `53-endcard` as holding the hand low (37.4%, 30 frames).
2. **Manual visual: the voice row is drawn over the music row.** C157 moved `54-voice` up 120 px from its imported position ([decision 0091](0091-c157-scene-005-hand-height.md)). The sound-wave icon now overlaps the music note and the two lines merge into one thick bar. The approved still shows two separate rows. Against that still, 18,249 of its 135,080 dark pixels are missing from the export's final Scene 005 frame, and 11,088 dark pixels appear where the still has none (4 px tolerance). The other five scenes have neither.

The final-frame gate did not catch the second failure: Scene 005 reads SSIM 0.9656, above the 0.95 bound. The C157 and C158 exports have the same layout, and decisions 0091 and [0092](0092-c158-flagship-explainer-studio-rerun.md) graded the scene as passing.

The whole-video result is Pass: frame 0 starts the video, the duration matches the narration, all six scenes and stills are present, and every final frame reaches SSIM 0.95.

### Six-scene scorecard

| Scene | Drawing share* | Hold (s)* | Longest stall (s)* | Hand on screen* | Speed p50 / p90 | Jumps >150 px, lift <2 frames | Median hand height | Final-frame SSIM | Result |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 001 | 31.7% | 3.77 | 0.37 | 74.1% | 1204 / 1656 | 0 | 63.7% | 0.9995 | Pass |
| 002 | 35.5% | 3.47 | 0.10 | 95.8% | 3610 / 5641 | 0 | 60.7% | 0.9990 | Pass |
| 003 | 31.1% | 4.63 | 0.10 | 100.0% | 2497 / 5362 | 0 | 61.8% | 0.9996 | Pass |
| 004 | 68.1% | 4.97 | 2.97 | 37.6% | 1534 / 4416 | 0 | 63.9% | 0.9993 | Pass |
| 005 | 35.1% | 4.67 | 0.33 | 91.0% | 3159 / 5692 | 0 | **42.8%** | 0.9656 | **Fail** (hand height; visual overlap) |
| 006 | 40.0% | 3.27 | 0.27 | 98.8% | 1789 / 5036 | 0 | 64.6% (0084 band) | 0.9990 | Pass |

\* Report-only under decision 0045 for these narration-tied scenes. Scene 004's longest stall (0.87 s in C158) and hand-on-screen share (99.8% in C158) would now miss their gates of at most 1.5 s and at least 55%. Both follow from C159 hiding the hand during speech waits, and neither can fail the scene. The approved cut's Scene 004 segment reads 2.87 s and 50.0%.

Scene 006's 64.6% is inside decision 0084's inclusive 43.6%–67.6% band for its 55.6% approved reference. Scene 004's five picked starts pass the 15-frame gate: `41-quick` +1 frame, `42-full` +3, `43-illustrated` +2, `44-text` +1 and `45-check` +1. The report matched six of the seven approved-video segments to the six stills; the closing nine-frame clear is unmatched, as in earlier runs.

## Visual review

This review was done from extracted frames of the export and of the studio's preview, not by watching playback.

### Scene 004 hand (decision 0093): Pass

- No hand at frames 659–662, in preview or export. It first appears at frame 664, the first frame drawn after the first stroke starts.
- No hand in the closing hold, frames 1162–1272. All 111 preview frames are identical, and every export frame reads at least SSIM 0.999 against the last.
- Not graded: `45-check`'s strokes last under one frame. With the wait before it now hidden, the check mark appears at frame 1162 with no hand. In C158 the hand travelled to it first. The report counts one hand frame for `45-check`; the review of frames 1160–1163 and the hold found none.

### Line thickness (C160)

Each drawn layer was compared while drawing, on its last drawing frame, just after completion and at scene end. Preview and export were compared at 79 frames (lowest SSIM 0.9757, differences at stroke edges from scaling).

- No line was seen to change width, while drawn or on completion, because of the renderer.
- One line does visibly thicken: the Scene 005 line between the music note and the end card, from about frame 1370 to 1375, as `54-voice`'s line is drawn 8 px above `52-music`'s. This is the overlap in failure 2.
- A different effect remains. Small parts of some letters stay blank until their layer completes and then appear at once: the "+" in `33-text`, the "K" and colon in `41-quick`, the "Y" in `42-full`, the "y" in `44-text`, parts of "AI" and "yours" in `54-voice`, and the "D" of "BOARD" in `61-logo`. C158's export had much larger gaps at these frames, and thin outlines that thickened on completion.

## Repeatability and evidence

Both `scripts/motion-report.mjs --whole-video --reference` runs used the same export, project, scene starts, approved stills and finished video, and ran at the same time. The report JSON, report Markdown, contact sheet, flagged-frames image and flagged-frames JSON are byte-identical; only `run-stats.json` differs.

| Evidence | SHA-256 |
| --- | --- |
| `project.json` (recorded after export; same as C158's) | `2C39705325DCC51059199D8A0F65B49DF31B2991AA2FF029BE605FB8F3FCC60F` |
| Fresh studio export MP4 | `C50942D6B81309E46520B47BFC898CB04BB6EC7A97D398856BA189DD85242B2B` |
| `scene-starts.json` | `E30BC0D168B480E0C53AA3B878D317526E0173FB7DB6B25B71A65246DF785610` |
| `motion-report.json` (both runs) | `C126FDA0382E5C80D7C6AC3D26326079A3F5D99C5A37ACF75B0CE4B36C57E2D3` |
| `motion-report.md` (both runs) | `537F508045AAD0C5DC286DBB40B361D96ABEA732CD8D81391DFE2EE633CCDE1F` |
| `contact-sheet.png` (both runs) | `EAC10635B061F9786423D619E5091EF24D84548B2F67F1D5588F83FE5D77DBEF` |
| `flagged-frames.png` (both runs) | `3060C62D220D631244F5093275BB54F0421CB514284FEA01D074E1C3A259D0B8` |
| `flagged-frames.json` (both runs) | `C0257B13972ECD874B8D51AEF16713E9DBD9D708A08C4B0179BEFB77A621E5CB` |

The run folder is `Documents/Animation Studio/pilot-eval-c161/`, outside the repository; its `manual-review/` folder holds the review sheets and the scripts that made them. All 646 files of the C155 and C158 run folders have the same hashes after this run as before it. The report runs took 342.8 s and 343.7 s.

## Time record

Owner-provided hands-on time: **not recorded**.

## What has to change before a pass

Scene 005 needs its approved layout back. With `54-voice` at its imported position, C155 measured the scene at 41.1%, under the 43% bound; the approved cut's own Scene 005 segment measures 33.6%. How to grade that scene is an owner decision and is not made here.

No artwork, narration, video, or hand asset is committed.
