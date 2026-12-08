# 0085. C146 Flagship Explainer studio production result

Status: recorded

Date: 2026-12-08

PRD sections affected: 15, 16, 16.3. This records the C146 production result under [0082](0082-wave16-flagship-explainer.md). It changes no code, threshold, reference rule, or artwork. It cites [0002](0002-measure-revision-before-full-production.md), [0030](0030-automated-motion-gates.md), [0041](0041-c056-wave4-sync-conflict-policy.md), [0045](0045-wave4-pen-waits-and-narration-pacing-reported.md), [0053](0053-whole-video-hand-height-band.md), [0083](0083-reference-matching-with-paper-and-placement.md), and [0084](0084-approved-closing-hand-height-band.md).

## Production

The six Flagship PSD groups were imported, traced, timed to the six C145 opening phrases, and exported through the Animation Studio UI. Since C145's optional transcription of the joined WAV had a malformed timestamp, the Studio word-timing upload was assembled from the six C145 clip-transcription JSON files, offset to the six first-word times in the manifest. It contains the 32 words in the six scene phrases and records the joined WAV hash. The joined narration is 57.467 seconds in this project document, or 1,724 frames at 30 fps. The exported MP4 is 1920×1080, 30 fps, 1,724 frames, and SHA-256 38508c6ee49d2a8423a76b6ba01f3c0a6b0f8626ea787cd00fdec46a660cb381.

The project folder, MP4, word-timing input, scene starts, reports and render-wait evidence remain outside the repository in Documents/Animation Studio/pilot-eval-c146/run1/. No artwork, audio or video is committed. The workflow did not use the production CLI to author or render the video.

## Grade: Fail

The whole-video checks pass: the cut starts at frame 0, matches the narration length within one frame, includes all six project scenes and stills, and every scene's final frame meets SSIM ≥ 0.95. The per-scene report has one graded failure: scene 004's 45-check targets word 19, "Choose" (frame 621), but has no video start (Fail); its timeline start is frame 824. The other four scene 004 object starts pass. All other graded object starts, speed and jump rows pass; the scene 004 drawing-share row is report-only because the scene is tied to narration words.

The report detects no on-screen hand in the production cut (0% hand-on-screen for all six scenes), so median hand height is unavailable for all six. The 43–66% band is therefore unmeasured for this export. The reference's values are context only and do not set the production result.

The reference block matched six segments to the six PSD stills and left one final blank-outro segment unmatched. It is read-only and does not change any Pass/Fail row.

## Scene timing and motion comparison

Reference measures are for its matched, read-only segments. Start delta is production start minus reference start. Percentages and seconds are rounded as printed by the report.

| Scene | Production / reference start (frame) | Delta | Drawing share production / reference | Hold seconds production / reference | Longest stall seconds production / reference | Hand on screen production / reference | Median hand height production / reference |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 001 | 0 / 0 | 0 | 31.5% / 26.1% | 3.80 / 3.43 | 0.37 / 0.13 | 0.0% / 94.7% | — / 61.5% |
| 002 | 168 / 142 | +26 | 35.5% / 62.9% | 3.43 / 1.30 | 0.17 / 0.43 | 0.0% / 80.8% | — / 62.8% |
| 003 | 365 / 339 | +26 | 34.9% / 60.8% | 4.33 / 2.40 | 0.07 / 0.67 | 0.0% / 63.5% | — / 59.6% |
| 004 | 600 / 612 | -12 | 28.6% / 59.1% | 15.27 / 8.03 | 0.20 / 2.87 | 0.0% / 50.0% | — / 59.4% |
| 005 | 1275 / 1284 | -9 | 37.5% / 82.8% | 4.47 / 1.20 | 0.20 / 0.57 | 0.0% / 63.1% | — / 33.6% |
| 006 | 1526 / 1499 | +27 | 43.9% / 71.4% | 2.97 / 1.37 | 0.13 / 1.10 | 0.0% / 72.3% | — / 55.6% |
The report's speed measures use different sources: production gates measure pen-tip speed, while the reference block measures hand-centroid speed. The production p50 and p90 gates pass in all six scenes; the values are shown beside the reference for context, not as a like-for-like comparison.

| Scene | Production pen-tip speed p50 / p90 | Reference hand-centroid speed p50 / p90 |
| --- | ---: | ---: |
| 001 | 1549 / 1631 | 1574 / 3159 |
| 002 | 4813 / 5694 | 2183 / 4916 |
| 003 | 3970 / 5499 | 1909 / 5105 |
| 004 | 2243 / 5351 | 1663 / 4240 |
| 005 | 4999 / 5690 | 2095 / 3793 |
| 006 | 2376 / 4905 | 1888 / 4746 |

The reference start differences and motion measures are reported beside production results, not used as acceptance thresholds. Scene 005's reference hand height is outside the selected 43–66% band; that read-only value cannot fail this production.

## Repeatability and files

The two scripts/motion-report.mjs runs used the same Studio export, project, scene-start file, six stills and finished-video reference with --whole-video --reference. motion-report.json, motion-report.md, contact-sheet.png, flagged-frames.png and flagged-frames.json are byte-identical between runs. run-stats.json differs because it records wall-clock and memory.

| Evidence | SHA-256 |
| --- | --- |
| Studio export MP4 | 38508c6ee49d2a8423a76b6ba01f3c0a6b0f8626ea787cd00fdec46a660cb381 |
| Studio project.json | 36085375efdd430a56a3a92cd0ca7c5c4be90a6914d94e43a370f61aa0202c1a |
| scene-starts.json | 2a780d342af0ae94b4eca29271a848d3425f73bac8b46db323ad3e8eba2fffd7 |
| C145-derived phrase word timings | e8c4fabbd2d3600edc0cb594c6f421d1a114730f2699312d94a0d408aa4404d0 |
| motion-report.json (both runs) | fda6ddb581296903e8891c166f98264c58d682692a6906de441ba8be18d2f947 |
| motion-report.md (both runs) | 936835e63ebcf3fd6fc1bc193e601afd6d899a9d8dc4efb2ad3beff6f56f4878 |
| contact-sheet.png (both runs) | 30f12ed63d56d34818914f758b369e706c603c13fe72f79054a7e1e801871b7b |
| flagged-frames.png (both runs) | f85f5c458c7e78f80ed0e1aa5b1be8a221a00c701f1d593ca68f8f60eb8dca6e |
| flagged-frames.json (both runs) | e376ffd71f37ef9847717726cbde2952bba9347285a73d5b865b66a5384a01f0 |

Run folders: Documents/Animation Studio/pilot-eval-c146/run1/reports/run1/ and .../reports/run2/. Motion-report wall-clock was 286.4 seconds for run 1 and 294.4 seconds for run 2; those analyses are separate from Studio render wait.

## Time (decision 0002)

| Category | Minutes | Evidence |
| --- | ---: | --- |
| Artwork preparation | Not recorded | C145 input manifest |
| Cue timing | Not recorded | No owner time supplied |
| Motion cleanup | Not recorded | No owner time supplied |
| Revision | Not recorded | No owner time supplied |
| Hands-on total | Not recorded | No owner time supplied |
| Studio render wait | 3.92 | Render input snapshot at 15:19:37; export completed at 15:23:32 local |

Week 1's 20 hands-on minutes remain the comparison baseline, but C146's owner time is not recorded, so the active-time comparison is unscored. Render wait is separate and is not added to hands-on time.

## Not verified

- No owner visual review or acceptance of the exported cut is recorded.
- Median hand height could not be measured in this export.
- Whether Bulb & Board accepts the cut is not verified.
