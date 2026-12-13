# 0097. C164 Flagship Explainer studio rerun result

Status: recorded

Date: 2026-12-13

Card: [C164 - Rerun the Flagship Explainer after the Scene 005 and lettering fixes](https://github.com/GHolmesDesigns/animation-studio/issues/347).

This records the C164 studio rerun on v0.96.1, after C162 ([0095](0095-hand-height-for-a-scene-the-approved-cut-draws-low.md)) and C163 ([0096](0096-c163-draw-the-parts-the-brush-never-reaches.md)). It changes no product behavior, thresholds, or gates.

## Studio run

C162's project was copied, without its old renders, to an external run folder and exported from `main` at `01f546f` through the studio's export route (the call Deliver's Export button makes), with the owner's `hand-right-marker` hand. The pen files frozen into the export match C161's. That project is C161's with `54-voice` back in its approved place on C161's stroke schedule, so the six scene word picks and narration timings are unchanged. The export did not change `project.json`. The approved stills, narration WAV and finished video match the hashes in [the Flagship manifest](../pilot/flagship-full-manifest.md).

The export is 1920×1080 at 30 fps, 1,724 frames (57.467 s), matching the narration's 1,724 frames.

## Grade: Pass

All six scenes pass their graded rows, the whole-video check passes, and the visual review found none of the earlier failures. The whole-video check: frame 0 starts the video, the duration matches the narration, all six scenes and stills are present, and every final frame reaches SSIM 0.95.

Scene 005's median hand height of 42.2% passes under decision 0095, which lowers that scene's minimum to 21.6% because the approved cut draws it at 33.6%. It would not pass the standard 43% minimum.

### Six-scene scorecard

| Scene | Drawing share* | Hold (s)* | Longest stall (s)* | Hand on screen* | Speed p50 / p90 | Jumps >150 px, lift <2 frames | Median hand height | Final-frame SSIM | Result |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 001 | 18.0% | 4.53 | 0.20 | 96.8% | 1187 / 1628 | 0 | 59.2% | 0.9995 | Pass |
| 002 | 35.5% | 3.47 | 0.10 | 95.8% | 3610 / 5646 | 0 | 60.7% | 0.9990 | Pass |
| 003 | 31.1% | 4.63 | 0.10 | 100.0% | 2498 / 5371 | 0 | 61.8% | 0.9996 | Pass |
| 004 | 67.8% | 5.03 | 3.10 | 37.3% | 1542 / 4481 | 0 | 64.2% | 0.9993 | Pass |
| 005 | 32.7% | 4.87 | 0.27 | 90.4% | 3159 / 5678 | 0 | 42.2% (0095 band) | 0.9996 | Pass |
| 006 | 40.0% | 3.27 | 0.27 | 98.8% | 1785 / 5037 | 0 | 64.6% (0084 band) | 0.9990 | Pass |

\* Report-only under decision 0045 for these narration-tied scenes. Three of these values would miss their Wave 3 gates and cannot fail the scene:

- Scene 001's drawing share is 18.0% (gate 30% to 80%; C161 read 31.7%). The bulb's rays used to appear when the layer finished; since C163 they appear early in the drawing, so the report's 95% ink mark is reached around frame 31 while the pen draws until frame 52. The approved cut's segment reads 26.1%.
- Scene 004's longest stall (3.10 s; gate at most 1.5 s) and hand on screen (37.3%; gate at least 55%) follow from the hand being hidden during speech waits (decision 0093), as in C161.

Every graded object start is within 15 frames of its word or is listed as a pen wait. Scene 004's picked starts read `41-quick` +1 frame, `42-full` +2, `43-illustrated` +2, `44-text` +1 and `45-check` +1. The report matched six of the seven approved-video segments to the six stills; the closing nine-frame clear is unmatched, as in earlier runs.

## Visual review

This review was done from extracted frames, rendered frames and automated comparisons, not by watching playback.

### Finished frames: Pass

Each scene's final export frame was compared with its approved still as a dark-pixel mask (4 px tolerance). All six have no missing and no extra pixels. Scene 005's two rows are separate again.

### Scene 004 hand (decision 0093): Pass

- No hand at frames 659–662, in preview or export. The hand is on screen at frame 664.
- No hand in the closing hold, frames 1162–1272. All 111 preview frames are identical, and every export frame reads at least SSIM 0.999 against the last.
- Not graded: `45-check` still appears at frame 1162 with no hand, as in C161.

### Lettering (decision 0096)

- The letter parts C161 found blank while drawing (`33-text`, `41-quick`, `42-full`, `44-text`, `54-voice`, `61-logo`) now draw with their text.
- Comparing each layer's last drawing frame with the next, in every colour, what still appears on completion is the stroke being drawn at that moment, plus three solid shapes: the yellow fills of the small bulbs in `25-idea`, the four bullets of `22-list`, and all of `45-check`, which draws in under one frame.
- Marks with no pen path appear as the pen passes near them, and the pen does not trace them. This is clearest in Scene 001: all five bulb rays are on screen by frame 20 while the hand is on the bulb outline.

### Line thickness (C160): Pass

No line was seen to change width in the extracted frames, and nothing appears along the edges of finished lines on completion. The Scene 005 thickening that C161 recorded is gone with the overlap. Preview and export were compared at 79 frames (lowest SSIM 0.9757 at frame 266).

Every frame on `main` was also rendered with the hand off and compared with its scene's finished picture. Scenes 001, 003, 004 and 005 never show ink that the finished picture lacks. Two cases do, neither a line drawn too wide, and both are left as observations:

- Scene 002, frames 205–221: `22-list` draws with gaps along the path of the strike-through until the strike is drawn over it.
- Scene 006, frames 1545–1628: faint specks along the bottom edge of the "Order on Fiverr" button.

## Repeatability and evidence

Both `scripts/motion-report.mjs --whole-video --reference` runs used the same export, project, scene starts, approved stills and finished video, and ran at the same time. The report JSON, report Markdown, contact sheet, flagged-frames image and flagged-frames JSON are byte-identical; only `run-stats.json` differs.

| Evidence | SHA-256 |
| --- | --- |
| `project.json` (recorded after export; same as C162's) | `8E529948312CC16396B3F3067211967BEF2907832974925C9DCA836B7E36F674` |
| Fresh studio export MP4 | `E5E45833FCE42CE09F53B0DCDFB8E71A6DAB419F17DE9A30210F90D734EE6459` |
| `scene-starts.json` | `E30BC0D168B480E0C53AA3B878D317526E0173FB7DB6B25B71A65246DF785610` |
| `motion-report.json` (both runs) | `086EAE4C24B26A2094F45DA34D17CE2011C33899DC633F756844F888F9B6ED8F` |
| `motion-report.md` (both runs) | `E934B60B32A199813D67F658451D8A687851B45C751CCC2250030A7299FF74C6` |
| `contact-sheet.png` (both runs) | `E094BB7674D44C03B8B947CD421F9E6079FDE08AA4ECD9590E31CC9717E4ABC9` |
| `flagged-frames.png` (both runs) | `D20C486E246E33C944AD5993FB8A0674687CE14F20C5242695538E8170BD08F9` |
| `flagged-frames.json` (both runs) | `6B10B4B61245263302F1E7A466F71C40BE691ED5E652FFE2FF12DE614687C320` |

The run folder is `Documents/Animation Studio/pilot-eval-c164/`, outside the repository; its `manual-review/` folder holds the review sheets and the scripts that made them. All 1,136 files of the C155, C158, C161 and C162 run folders have the same hashes after this run as before it. The report runs took 344.1 s and 344.3 s.

## Time record

Owner-provided hands-on time: **not recorded**.

No artwork, narration, video, or hand asset is committed.
