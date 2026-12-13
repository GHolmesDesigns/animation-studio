# Pilot comparison scorecard

Sample: The Spine Week 1, scenes 003–005, time `00:00:23:21`–`00:00:56:17` at 30 fps (`HH:MM:SS:FF`)

Revision: scene 005 starts 45 frames later; foreground-card path group draws before the laptop outline

Reviewer: Garnie Holmes — **Approved**

Target: 20% less active revision time — **Approved**

Evaluation date: 2026-11-23 (C093 Brightwell re-run: stopped at scene 001 before export, Fail; the approved cut is reference only beside C087's cut. C088: brief recorded, no revised cut; C087's Fail stands). 2026-11-17 (C055 re-run after C057–C060: **Wave 4 sync Fail** as run, and **Pass** when the same exports are re-scored under decision 0045 (grading rule changed, cuts did not); both cuts exported and scored; the first run of 2026-11-15 stopped before export and stays below as history. 2026-11-14: C049 re-score: every motion row Pass, scene 003 hand height 52.2%. C048 re-score: scene 003 hand height 41.3%, Fail at the 5% window. C047 re-score: scene 003 character-first Pass, head at frame 0. C046 re-score: lift-less jumps Pass, 0 / 0 / 0. C029 owner review on 2026-11-12 remains the matched-revision Pass; C021 Fail and C018 / C010 history remain below)

Decision records: [`0066-c093-brightwell-rerun-result.md`](../decisions/0066-c093-brightwell-rerun-result.md) · [`0062-c088-brightwell-revision-not-run.md`](../decisions/0062-c088-brightwell-revision-not-run.md) · [`0049-c070-week1-full-production-result.md`](../decisions/0049-c070-week1-full-production-result.md) · [`0050-trace-a-layer-drawn-only-in-coloured-lines.md`](../decisions/0050-trace-a-layer-drawn-only-in-coloured-lines.md) · [`0046-c055-wave4-sync-result-pass-under-0045.md`](../decisions/0046-c055-wave4-sync-result-pass-under-0045.md) · [`0045-wave4-pen-waits-and-narration-pacing-reported.md`](../decisions/0045-wave4-pen-waits-and-narration-pacing-reported.md) · [`0044-c055-wave4-sync-rerun-fail.md`](../decisions/0044-c055-wave4-sync-rerun-fail.md) · [`0040-c055-wave4-sync-result-fail.md`](../decisions/0040-c055-wave4-sync-result-fail.md) · [`0037-wave3-motion-result-pass.md`](../decisions/0037-wave3-motion-result-pass.md) · [`0035-c040-wave3-automated-rescore.md`](../decisions/0035-c040-wave3-automated-rescore.md) · [`0029-c029-wave2-matched-comparison-pass.md`](../decisions/0029-c029-wave2-matched-comparison-pass.md) · [`0023-c024-owner-pen-review-partial-pass.md`](../decisions/0023-c024-owner-pen-review-partial-pass.md) · [`0022-c024-owner-pen-review-fail.md`](../decisions/0022-c024-owner-pen-review-fail.md) · [`0019-c021-owner-review-fail.md`](../decisions/0019-c021-owner-review-fail.md) · [`0018-c021-visual-review-not-performed.md`](../decisions/0018-c021-visual-review-not-performed.md) · [`0012-pilot-evaluation-recommendation.md`](../decisions/0012-pilot-evaluation-recommendation.md) · [`0014-prepared-art-pilot-result.md`](../decisions/0014-prepared-art-pilot-result.md) · [`0015-layer-raster-reveal-finals.md`](../decisions/0015-layer-raster-reveal-finals.md) · [`0016-matched-revision-visual-pass-timing-pending.md`](../decisions/0016-matched-revision-visual-pass-timing-pending.md) · [`0017-matched-revision-20-percent-pass.md`](../decisions/0017-matched-revision-20-percent-pass.md)

## Scoring rules

Use `Pass`, `Fail`, or `Pending` for every evidence row.

- `Pass` requires the reviewer named above and a reference to an output, time entry, or observation.
- `Fail` records the visible deviation or unacceptable behavior and any correction minutes.
- `Pending` means the input, observation, or approval is missing. It contributes no pass and keeps the overall result `Pending`.
- Wave 4 object-start rows are scored by the motion report, not by the reviewer. `Pass` means the object's actual start is within 15 frames of the start of its selected narration word (decision 0041). Drift from the approved cut's start is printed beside it for reference and never changes the row. A gated object with no selected word, or more than one, is `Fail`. An object that waits for the pen (decision 0042) is scored the same way: a start more than 15 frames after its word is a `Fail`, and the wait does not widen the tolerance. This is the rule the as-run C055 result was scored with; the next bullet (decision 0045) replaces it for a run scored with a report built from C061 on. See `sync-targets.md`.
- From decision 0045 (built by C061), a drawn object that waited for the single pen is not graded: it is listed with its wait and is not a miss, and only a drawn object that starts late while the pen was free is `Fail`. In a scene with a word-anchored object, the drawing share, hold, longest stall and hand-on-screen rows show their value as report-only and cannot fail the scene; every other Wave 3 row still grades. These rules apply to a run scored with a report built from C061 on. A run scored earlier keeps the result it was scored with.
- The current workflow and pilot workflow are scored independently on the exact approved revision. The completed MP4 is the quality baseline and is not recreated solely for timing. The pilot passes only if every required quality row passes and the agreed revision-time target is met.

## Output and baseline links

Studio artwork and local evaluation outputs stay outside the repository. Paths below are relative to the G.Holmes Designs OneDrive Week 1 root unless noted.

| Artifact | Reference | Status |
| --- | --- | --- |
| Approved baseline cut (quality reference) | `(16x9) Week 1 — The One Path I Never Tested - October 2026_video_1080.mp4`, excerpt `00:00:23:21`–`00:00:56:17` | Present — SHA-256 `3BC8A06EBD1386A0A7BA825949AD33DE13C0D2CF393833585D5033FDA37DA1FB` |
| Pilot first-cut MP4 (C029) | Local eval: `Documents/Animation Studio/pilot-eval-c029/out/first-cut.mp4` (studio freeze `projects/c029_wave2_first_cut/renders/studio_mwdff845_2x23/export.mp4`) | **Present** — 1920×1080 H.264 + AAC, 30 fps, 986 frames, 32.866667 s; SHA-256 `BA56AE3F50A4CECA8683FF4E680AB0877C5CFA742A3CFCC4C31488353C78CA45`; freeze snapshot document SHA-256 `F23F5BEEADDDF7B889A09520B0D4B4E35C5CF8D9FFC52C2036473EE2F63BBA37` |
| Pilot revised-cut MP4 (C029) | Local eval: `Documents/Animation Studio/pilot-eval-c029/out/revised-cut.mp4` (project `c029_wave2_revised_cut`, freeze `revised_cut`) | **Present** — 1920×1080 H.264 + AAC, 30 fps, 986 frames, 32.866667 s; SHA-256 `CA7EFC4994D6C0A9F7FA6BA30DB6D4613925549EFF5ABEE5DC8989F54C8142F7`; freeze snapshot document SHA-256 `FD06022195358D44935266506AFB1B694ED07956461927EEDF147AA81E1C55AA` |
| Pilot first-cut MP4 (C040) | Local eval: `Documents/Animation Studio/pilot-eval-c040/out/first-cut.mp4` (project `c040_wave3_first_cut`, freeze `first_cut`) | **Present** — 1920×1080 H.264 + AAC, 30 fps, 986 frames, 32.866667 s; SHA-256 `AE990ABB1073C12F67AC122C922B143968CDBEE1923F0480D69AEB811532E495`; freeze snapshot document SHA-256 `F1708BB8D49D1C8E2D1868DCD9FBF16C00C1D15D489A0C02F42209C6EC8285A6` |
| Pilot revised-cut MP4 (C040) | Local eval: `Documents/Animation Studio/pilot-eval-c040/out/revised-cut.mp4` (project `c040_wave3_revised_cut`, freeze `revised_cut`) | **Present** — 1920×1080 H.264 + AAC, 30 fps, 986 frames, 32.866667 s; SHA-256 `289CB8FE6757A73DB1CBBEBDDDFCEA6DDE70DF0697C433C110803FB1F9A03853`; freeze snapshot document SHA-256 `7D499966EAFC81EA2D6CC568586EA6A9372CF115E5A4CE7624A8B35376443A80` |
| C040 motion reports | `Documents/Animation Studio/pilot-eval-c040/reports/first-cut/` and `reports/revised-cut/` (`motion-report.json`, `motion-report.md`, `contact-sheet.png`, `flagged-frames.png`) | **Present** — hashes in the Wave 3 section below. The report sets every motion row. |
| Pilot first-cut MP4 (C046 re-export) | Local eval: `Documents/Animation Studio/pilot-eval-c046/out/first-cut.mp4` (C040 project `c040_wave3_first_cut` copied unchanged, freeze `first_cut`) | **Present** — 1920×1080, 30 fps, 986 frames; SHA-256 `9B91AAC5A9BF9F96BDB28416770D4CFB483A0962B127B4472E0CE943AB903BD0`; freeze snapshot document SHA-256 `F1708BB8D49D1C8E2D1868DCD9FBF16C00C1D15D489A0C02F42209C6EC8285A6`, identical to C040 |
| Pilot revised-cut MP4 (C046 re-export) | Local eval: `Documents/Animation Studio/pilot-eval-c046/out/revised-cut.mp4` (C040 project `c040_wave3_revised_cut` copied unchanged, freeze `revised_cut`) | **Present** — 1920×1080, 30 fps, 986 frames; SHA-256 `B56DBA086BD05BE65905141A226AC5DCDBF23B9CCA82A4421F502E0D11EC11DC`; freeze snapshot document SHA-256 `7D499966EAFC81EA2D6CC568586EA6A9372CF115E5A4CE7624A8B35376443A80`, identical to C040 |
| C046 motion reports | `Documents/Animation Studio/pilot-eval-c046/reports/first-cut/` and `reports/revised-cut/` | **Present** — hashes in "Re-score after C046" below. |
| Pilot first-cut MP4 (C047 re-export) | Local eval: `Documents/Animation Studio/pilot-eval-c047/out/first-cut.mp4` (C040 project copied, scene 003 reassembled, freeze `first_cut`) | **Present** — 1920×1080, 30 fps, 986 frames; SHA-256 `CC4E21DAC92A0EB9111662A67BAF4880542E5DDA51C683CDA3CF7705013A04DB`; freeze snapshot document SHA-256 `4390FBD35F5217D403DB44F796C638134A45F8B6F2240D32D7B8F7FE4FCA81D2` |
| Pilot revised-cut MP4 (C047 re-export) | Local eval: `Documents/Animation Studio/pilot-eval-c047/out/revised-cut.mp4` (C040 revised project copied, scene 003 reassembled, freeze `revised_cut`) | **Present** — 1920×1080, 30 fps, 986 frames; SHA-256 `4A752A07E55B016A76BFF2501DCFFC3A1AE1A2D157E3F1D5B2EBFD9016FF54F9`; freeze snapshot document SHA-256 `F171A675015FA34532A92AE5D67BDDF8A948F1A062AB312F46E2F292E5DE3C06` |
| C047 motion reports | `Documents/Animation Studio/pilot-eval-c047/reports/first-cut/` and `reports/revised-cut/` | **Present** — hashes in "Re-score after C047" below. |
| Pilot first-cut MP4 (C048 re-export) | Local eval: `Documents/Animation Studio/pilot-eval-c048/out/first-cut.mp4` (C047 project copied, scene 003 whiteboard and screen drawn by the pen and paced-fit, freeze `first_cut`) | **Present** — 1920×1080, 30 fps, 986 frames; SHA-256 `DB29C95BFE516A06CEABC5F5B586A2C70AF18385B70229263E6ED39F3378CB8B`; freeze snapshot document SHA-256 `054CE422316DEC0EECC91AF236B11E9C89B6318A2CA840C8CCBFBBC4E310C8C6` |
| Pilot revised-cut MP4 (C048 re-export) | Local eval: `Documents/Animation Studio/pilot-eval-c048/out/revised-cut.mp4` (C047 revised project copied, scene 003 whiteboard and screen drawn by the pen and paced-fit, freeze `revised_cut`) | **Present** — 1920×1080, 30 fps, 986 frames; SHA-256 `82537D74070C50AA2090C80DA8300DBD7EB20FDD2D8B7F2C9B910D91832B1BAC`; freeze snapshot document SHA-256 `EBA750E0DBC3E44B2C59CEA209A98321948480ED76D6685B20B4FBE281C58D5E` |
| C048 motion reports | `Documents/Animation Studio/pilot-eval-c048/reports/first-cut/` and `reports/revised-cut/` | **Present** — hashes in "Re-score after C048" below. |
| Pilot first-cut MP4 (C055 re-run, Wave 4) | Local eval: `Documents/Animation Studio/pilot-eval-c055-rerun/out/first-cut.mp4` (C048 project with C052 words, anchored and paced-fit on `main` `3a048a0`, freeze `c055_first_cut`) | **Present** — 1920×1080, 30 fps, 986 frames; SHA-256 `FB68CD0E75429451F0C684B00E213458261C107ACA120B6E51B589118E58C4F5`; freeze snapshot document SHA-256 `F8B4AB220AE1F87A8AFD67377B7F3CD87DFE40E417A70E40887B0C0BB00A85B1` |
| Pilot revised-cut MP4 (C055 re-run, Wave 4) | Local eval: `Documents/Animation Studio/pilot-eval-c055-rerun/out/revised-cut.mp4` (freeze `c055_revised_cut`) | **Present** — 1920×1080, 30 fps, 986 frames; SHA-256 `D8487C7E7CB35EEC7D8480E61DBE2713B14A89EC6329AB023B14D9875B4F104F`; freeze snapshot document SHA-256 `E35471CC0FDE6E6C1ECB61FD590A6E29CCFA0E1544A275BC9288D1D6D9796B62` |
| C055 re-run motion reports | `Documents/Animation Studio/pilot-eval-c055-rerun/reports/first-cut/` and `reports/revised-cut/` (`motion-report.json`, `motion-report.md`, `contact-sheet.png`, `flagged-frames.png`, `flagged-frames.json`); second pass in `reports-run2/` | **Present** — hashes and the byte-identical check in "Re-score after Wave 4 (C055)" below. Wave 4 sync result as run: Fail. |
| C055 re-score motion reports (decision 0045) | `Documents/Animation Studio/pilot-eval-c055-rescore/reports/first-cut/` and `reports/revised-cut/` (the five report files); second pass in `reports-run2/`. Same exports as the re-run row above, scored by the report built in C061. | **Present** — hashes, the byte-identical check and the comparison with the as-run reports in "Re-score under decision 0045" below. Wave 4 sync result under decision 0045: Pass. |
| Current-workflow revised cut | Owner-run in the current The Spine workflow (outside repo) | **Present** — Garnie Holmes applied the C001 brief once; timed as a 5-minute sitting (2026-11-11). Cut stays outside the repository. |
| Narration WAV (manifest handoff) | `Narration handoff - 003.wav` under the Week 1 root | **Verified** — SHA-256 `AD9C3FC9F85E8D330DEACC01DB1B4757D95D6C6E8205C1E1BD3AD3B191BB584D` (5,810,850 bytes) |
| Scene 003–005 production plans (C029) | Local eval: `Documents/Animation Studio/pilot-eval-c029/` assembled handoffs + approved plans from real layer PNGs (propose → fill sweep → approve → assemble) | Observed — plans and artwork outside the repo; not hand-authored placeholders |
| C021 prepared-art cuts (historical Fail) | Local eval only: `Documents/Animation Studio/pilot-eval-c021/out/` | Retained — owner Fail 2026-11-11 (decision 0019); superseded for the live gate by C029 |
| C018 stroke-only cuts (historical Fail) | `Documents/Animation Studio/pilot-eval-c018/out/` | Retained — failed source fidelity (owner review, 2026-11-10) |
| Scene 005a path proposal (production sample) | `Animation Cells/1920x1080_The_Spine_Week_01-005a.png` | C019: **38** unresolved regions (was 421); `approve()` ok after resolve; propose 414 ms. Human 30-minute clearing sitting still owner-timed. |
| Synthetic fixture contrast | `fixtures/prepared-scene` + project test for cards-before-laptop revise | Observed — CI regression for object-cue re-derivation after draw-order revise |

## First-cut production time log

C029 production-contour prep for scenes 003–005. Hands-on minutes exclude unattended waits. Region clearing used batch resolve in the outside-repo prep helper (same pattern as scene 005a technical approve), not a stopwatched studio-page sitting per region — logged honestly below.

| Work segment | Pilot active minutes | Notes |
| --- | ---: | --- |
| Artwork preparation (reuse C010 / C021 prepared handoffs 003–005) | < 1 | Handoffs already on disk; copied into the outside-repo C029 workspace. |
| Path proposal + fill sweeps (all layers) | ~5 | `prep-scene.mjs`: propose ink paths and fill sweeps for every layer PNG. |
| Path cleanup / region resolution | ~10 | Batch `resolveRegion` + `approve()` per layer after fill; not a human studio-page clear of each region. |
| Assembly (C028) | ~2 | Assemble approved plans onto prepared handoffs; write compact handoffs. |
| Cue timing + narration fit (C025) | ~3 | Scene cues 0 / 396 / 690; fit each scene into its window; project `c029_wave2_first_cut`. |
| Freeze and export first cut | < 1 hands-on | Studio freeze `studio_mwdff845_2x23`; encode wait separate (~2–3 min unattended). |
| **Combined first-cut active time** | **~21** | Production-sample path; not compared to full production timing (decision 0002). |

## C040 first-cut production time log

Rebuild of scenes 003–005 from the split Week 1 PSD on 2026-11-13. The segments below are the measured script run (prepare, propose, fill, approve, assemble, wipe, paced fit). They are not a stopwatched studio-page sitting. Encode wait is in the C040 render-wait log.

| Work segment | Pilot active minutes | Notes |
| --- | ---: | --- |
| Artwork intake | 0.018 | `checkArtworkIntake` on the split PSD. SSIM 0.99990 / 0.99999 / 0.99992. |
| Prepare scenes 003–005 | 0.017 | Layer-name draw numbers. 242 + 163 + 608 ms. |
| Propose, fill, and approve every layer | 0.093 | 1,734 + 1,681 + 2,181 ms. Regions batch-resolved, then `approve()`. |
| Assemble scenes 003–005 | 0.003 | Order source `layer-names`. 41 + 44 + 51 ms. |
| Project, narration, cues, wipes, paced fit | 0.060 | Cues 0 / 396 / 690. Character layers stay on the pen; every other layer wipes left to right. 238 + 1,040 + 2,355 ms. |
| **Combined first-cut active time** | **0.191** | Sum of the rounded segments. Not a full-production timing (decision 0002). |

## Motion and fidelity rubric

| Required check | Pass condition | Current workflow | Pilot workflow | Evidence / correction notes |
| --- | --- | --- | --- | --- |
| Source fidelity | Final frames preserve the approved composition, character, laptop, paper-card placement, lettering, and yellow accent. | **Pass** | **Pass** | Pilot: owner review 2026-11-12 after watching both C029 cuts (decision 0029): Pass. C021 Fail (decision 0019) and C018 Fail remain historical only. Current: owner-run C001 revision from the approved baseline (Garnie Holmes, 2026-11-11). |
| Path direction | Each visible contour draws in a deliberate direction without an obvious backward or mid-contour start. | **Pass** | **Pass** | Pilot: owner review 2026-11-12 (decision 0029): Pass on both cuts. Current: same approved contours; owner revision changes only cue and draw order. |
| Path and pass order | Contours, ink, color accents, and shading appear in the approved order; the revision changes only the named scene 005 path groups. | **Pass** | **Pass** | Pilot: owner review 2026-11-12 (decision 0029): Pass. Revised cut keeps cards (`lyr_005b`) before laptop (`lyr_005a`); other cues unchanged. Current: cards before laptop after revision. |
| Pen lifts | The hand lifts at intentional path boundaries and does not drag across blank space or unrelated contours. | **Pass** | **Pass** | Pilot: owner review 2026-11-12 (decision 0029): Pass on the production-contour cuts with the C024 pen. Earlier C021 Fail (no pen) and C024 Fail-on-boxes / Partial-pass (0022 / 0023) stay historical. Current: existing hand-reveal workflow on approved art. |
| Overlapping artwork | Occluded contours do not draw through the laptop, character, cards, desk, or other foreground objects; final stacking still matches `005.png`. | **Pass** | **Pass** | Pilot: owner review 2026-11-12 (decision 0029): Pass. Current: brief keeps final stacking. |
| Cue timing | Scene starts match the approved narration cues within one frame at 30 fps. | **Pass** | **Pass** | Both: first cut 0 / 396 / 690; revised scene 005 at 735. Pilot: machine-verified (frame numbers). Owner noted voiceover pacing still feels loose while scoring quality Pass (decision 0029). |
| Revision isolation | The 45-frame scene 005 delay and named draw-order change apply; other cues and final stacking remain unchanged. | **Pass** | **Pass** | Pilot: cues 0 / 396 / 735; cards before laptop re-applied; 003 / 004 cues unchanged (machine-verified). Current: owner applied only the C001 brief. |
| Reopen and recovery | Approved paths, timing, and layering persist after reopen; the original cut remains reproducible. | **Pass** | **Pass** | Pilot: revised cut opened from a copy of the first-cut project with renders dropped; first-cut freeze `studio_mwdff845_2x23` retained. Current: started from an editable copy of the approved baseline (decision 0002). |

## Wave 3 motion gates (C040)

Authority is `motion-targets.md` (decision 0030). Values are scenes 003 / 004 / 005 from `scripts/motion-report.mjs` on 2026-11-13. Speed is the hand centroid. A Fail stays a Fail. No row below uses an owner frame-by-frame watch.

Report SHA-256, first cut then revised cut:

| File | First cut | Revised cut |
| --- | --- | --- |
| `motion-report.json` | `7E1B577EAD22A96E69324300384CD13B91CE82C372F35C435059A7D2B680B7BC` | `F5B03191FE030E9F762A5F9033A3F4728B24BB6BC62DB2CEDE577EFD0C071CFF` |
| `motion-report.md` | `861E2B92168FA29030D23BC625ECC58D4FA3E5870022E3964E7A2C6C6748A7BD` | `FB2650ECB35948482E7289B08EC946832F29B086E9694A5D4D007DD111AB952F` |
| `contact-sheet.png` | `C64307C50F9667A5C4D3BB469C9042FC56FE10D01A6588412B8AA293323D4615` | `D635EA3EE2891EBCCAF45D0A4F74D8B8308FF68E23630F8FD062A07A1C223AAA` |
| `flagged-frames.png` | `7A827B9363295963AA2E7AA407C5265652B9E72D481E83DBE11E35A02B6F63D9` | `7A827B9363295963AA2E7AA407C5265652B9E72D481E83DBE11E35A02B6F63D9` |

| Motion row | Gate | First cut (003 / 004 / 005) | Revised cut (003 / 004 / 005) | Result |
| --- | --- | --- | --- | --- |
| Drawing share | 30–80% of the scene | 50.5% / 60.2% / 49.7% | 50.5% / 52.2% / 58.6% | **Pass** |
| Hold on the finished picture | ≥ 2.0 s | 6.33 / 3.23 / 4.57 s | 6.33 / 4.73 / 3.07 s | **Pass** |
| Longest stall while drawing | ≤ 1.5 s | 0.30 / 0.33 / 0.43 s | 0.30 / 0.33 / 0.43 s | **Pass** |
| Pen or hand speed, p50 / p90 | p50 ≤ 5,700; p90 ≤ 12,600 px/s | p50 1,553 / 1,102 / 1,190; p90 4,767 / 3,118 / 3,106 | p50 1,553 / 1,102 / 1,190; p90 4,767 / 3,118 / 3,114 | **Pass** — hand centroid |
| Jumps > 150 px with a lift < 2 frames | 0 | 168 / 138 / 225 | 168 / 138 / 225 | **Fail** |
| Hand on screen while drawing | ≥ 55% | 91.5% / 91.6% / 89.9% | 91.5% / 91.6% / 89.9% | **Pass** |
| Median hand height | 45–65% of frame height | 24.4% / 55.0% / 53.6% | 24.4% / 55.0% / 53.6% | **Fail** on scene 003; **Pass** on 004 and 005 |
| Numbered draw order | Character's first part starts first | head at frame 17, wipes at frame 15 / head at 0 / head at 0 | same scene-local frames | **Fail** on scene 003; **Pass** on 004 and 005 |
| Final frame vs approved still (SSIM) | ≥ 0.95 | 0.9977 / 0.9985 / 0.9975 | 0.9977 / 0.9982 / 0.9975 | **Pass** |

Scene 003 is the same report on both cuts. On the revised cut, scene cues are 0 / 396 / 735, and `13-desk-cards` is before `11-laptop` in draw order. Both of those layers wipe, so each report starts them at scene frame 158.

### Re-score after C046 (2026-11-13)

Card C046 ([#98](https://github.com/GHolmesDesigns/animation-studio/issues/98)) moves the pen only between strokes it draws, and scores jumps on that path (decision 0021 and 0030 addenda). Both C040 projects were copied unchanged, frozen with the same production hand, re-exported, and scored with the same report. The freeze snapshot documents are byte-identical to C040's, so only the engine changed. Thresholds are unchanged. This is owner-run pilot evidence, separate from local and CI results.

| File | First cut | Revised cut |
| --- | --- | --- |
| `motion-report.json` | `C0348BFB9D764A20F600DE1877566171C815BE23A9282C04938E1B10452B0EDB` | `7EAA3C8893E4709FAEAD188BC36D144F7B6DE06E0BFD92CB26A67D85267910A8` |
| `motion-report.md` | `3DDD827FF132EE5F622B1E623A1DFE8DEB665B31B0134841E41E05974548147B` | `992C3CCDB8DABA9CABEBB5A6665FE24772E1F15D572ABA727F48DA2751531916` |
| `contact-sheet.png` | `9ADEF0F60F0FE3C55C7DE857B4C180B33B8BBC744C758A047EDB860175FE8FF2` | `4BAD3597BBCE1C846C54ABC584F774E5460FF2BE8B3348E3DA070F42C3F74D87` |
| `flagged-frames.png` | `AAA4504BC5C9D5747E9FF5A7D029D1FF85B081B9D6AFF0F8903518BFEE063FEF` | `F88DDE7BD68410ADE8623BE04B889222107507E9597C1F94436CCC45FE99367C` |

| Motion row | Gate | First cut (003 / 004 / 005) | Revised cut (003 / 004 / 005) | Result |
| --- | --- | --- | --- | --- |
| Drawing share | 30–80% of the scene | 50.5% / 59.5% / 49.7% | 50.5% / 51.6% / 58.6% | **Pass** |
| Hold on the finished picture | ≥ 2.0 s | 6.33 / 3.23 / 4.57 s | 6.33 / 4.73 / 3.07 s | **Pass** |
| Longest stall while drawing | ≤ 1.5 s | 0.30 / 0.33 / 0.43 s | 0.30 / 0.33 / 0.43 s | **Pass** |
| Pen or hand speed, p50 / p90 | p50 ≤ 5,700; p90 ≤ 12,600 px/s | p50 1,495 / 1,165 / 1,188; p90 4,662 / 3,072 / 3,153 | p50 1,495 / 1,165 / 1,190; p90 4,662 / 3,072 / 3,162 | **Pass** — hand centroid |
| Jumps > 150 px with a lift < 2 frames | 0 | 0 / 0 / 0 | 0 / 0 / 0 | **Pass** (C040: 168 / 138 / 225) |
| Hand on screen while drawing | ≥ 55% | 91.0% / 91.5% / 89.9% | 91.0% / 91.5% / 89.9% | **Pass** |
| Median hand height | 45–65% of frame height | 24.4% / 54.7% / 53.6% | 24.4% / 54.7% / 53.6% | **Fail** on scene 003 (C048); **Pass** on 004 and 005 |
| Numbered draw order | Character's first part starts first | head at frame 17, wipes at frame 15 / head at 0 / head at 0 | same scene-local frames | **Fail** on scene 003 (C047); **Pass** on 004 and 005 |
| Final frame vs approved still (SSIM) | ≥ 0.95 | 0.9977 / 0.9985 / 0.9975 | 0.9977 / 0.9982 / 0.9975 | **Pass** |

Every row keeps its C040 result except the jump row. Speed, hand on screen, scene 004's drawing share and scene 004's hand height moved slightly, because the hand no longer detours to strokes it does not draw during lifts. Scenes 004 and 005 now pass every gate on both cuts.

### Re-score after C047 (2026-11-13)

Card C047 ([#99](https://github.com/GHolmesDesigns/animation-studio/issues/99)) scores a wipe, fade, or pop from the frame it starts appearing (decision 0030 addendum). Scene 003's layers `01-screen-windows` and `03-laptop` were renamed to `06-screen-windows` and `07-laptop` in the Week 1 PSD and in `Assets/Pilot Assets/003/`. Stacking is unchanged. Intake on scenes 003–005 passed with the same stack-back SSIM as C040: 0.99990 / 0.99999 / 0.99992. Draw order is `02-head`, `04-torso`, `05-arms-hands`, then the five background layers. Scene 003 was reassembled and paced-fit; scenes 004 and 005 were not rebuilt. Both cuts were re-exported and scored with the same targets.

| File | First cut | Revised cut |
| --- | --- | --- |
| `motion-report.json` | `9811F382549F79AD2FDA28BEBEDABA823F03613FB397546A1084F9F2F82B9397` | `F2A59916950AB159AEFF9A4FD327EA9D9E5ABDB63EDDC4319FF2BDE70C6C94EE` |
| `motion-report.md` | `EE578048263A083B6585FD158D8C5C69973CB9D8D075BDBA5D76486084AF6448` | `25FB34C9B841C59BA9363F9264F4D826CE8F43E0EE62B9502DA5AECD6C1728B3` |
| `contact-sheet.png` | `707F8D84E141F02926AAE0554453B00E3FB5ACBDFCE218F906E0A2E450069FF1` | `01153EBB8968983FD6E3968F0D9C65E212C7D69777FF27B710D126D90C760F38` |
| `flagged-frames.png` | `0C6EFF1284C28A341C82B65A3A5FC7C2DEAFFECD41B5F183D7F59648CD3D8621` | `4B4B743430A62D0FC1CECD69FE8CCF6370F437FA1537ACC3A26371626470021A` |

| Motion row | Gate | First cut (003 / 004 / 005) | Revised cut (003 / 004 / 005) | Result |
| --- | --- | --- | --- | --- |
| Drawing share | 30–80% of the scene | 42.4% / 59.5% / 49.7% | 42.4% / 51.6% / 58.6% | **Pass** |
| Hold on the finished picture | ≥ 2.0 s | 6.43 / 3.23 / 4.57 s | 6.43 / 4.73 / 3.07 s | **Pass** |
| Longest stall while drawing | ≤ 1.5 s | 0.43 / 0.33 / 0.43 s | 0.43 / 0.33 / 0.43 s | **Pass** |
| Pen or hand speed, p50 / p90 | p50 ≤ 5,700; p90 ≤ 12,600 px/s | p50 1,412 / 1,165 / 1,188; p90 4,444 / 3,072 / 3,153 | p50 1,412 / 1,165 / 1,190; p90 4,444 / 3,072 / 3,162 | **Pass** — hand centroid |
| Jumps > 150 px with a lift < 2 frames | 0 | 0 / 0 / 0 | 0 / 0 / 0 | **Pass** |
| Hand on screen while drawing | ≥ 55% | 87.0% / 91.5% / 89.9% | 87.0% / 91.5% / 89.9% | **Pass** |
| Median hand height | 45–65% of frame height | 22.8% / 54.7% / 53.6% | 22.8% / 54.7% / 53.6% | **Fail** on scene 003 (C048); **Pass** on 004 and 005 |
| Numbered draw order | Character's first part starts first | head at frame 0, wipes at frame 187 / head at 0 / head at 0 | same scene-local frames | **Pass** |
| Final frame vs approved still (SSIM) | ≥ 0.95 | 0.9977 / 0.9985 / 0.9975 | 0.9977 / 0.9982 / 0.9975 | **Pass** |

Scene 003 is the same report on both cuts. `02-head` starts at scene frame 0. The torso starts at frame 35 and the arms at frame 74. The five background wipes start together at frame 187, after the arms. Nothing starts before the head. The hand's first stroke is `02-head`, not a wiped layer. Scenes 004 and 005 still pass. Their wipe starts are now the on-screen frame (181 and 143) rather than the stroke stamp 15 frames later. On the revised cut, `13-desk-cards` is still before `11-laptop`; both wipe, so both start at scene frame 143. Scene 003's final-frame SSIM is 0.9977. Jump counts stay 0. Scene 003's hand height is 22.8% and stays Fail for C048.

### Re-score after C048 (2026-11-13)

Card C048 ([#100](https://github.com/GHolmesDesigns/animation-studio/issues/100)) shortens hops of up to 150 px to a 1-frame lift and draws scene 003's `30-whiteboard` and `06-screen-windows` with the pen after the character. The other background objects still wipe. Both C047 projects were copied, scene 003 was paced-fit again, and both cuts were re-exported and scored with the same targets. Scenes 004 and 005 were not rebuilt. Thresholds are unchanged. Every fill stroke on the five drawn objects stayed zero-time under the unchanged fill rules, so the 25% fill cap had no live fill pass to spend. The measured scene 003 median is 41.3%, below 45%. The row stays Fail. No other lever was used.

| File | First cut | Revised cut |
| --- | --- | --- |
| `motion-report.json` | `1C157F1C758797B9F33F24F71AE4E908AE6D2FB0C7F7BE1E789768B464FE87A9` | `20B6A84AC667560A3CF29E6ACEFF52070A2F2DB69C133FCEAA2136338CB1912F` |
| `motion-report.md` | `0196F40CE710C7C5C2EE21AFA122D9BC0BC96FEC78A2E6CCD383FF72D6DADFAA` | `285420D2C607848E7D88AEAD73CBB22AF7C549032533D658E00772DA43842F64` |
| `contact-sheet.png` | `D9A88254B22245A606840E08787BC48AD1512BA498743EA87EC738F38E5DE6A9` | `BA32EB82A3F15C48757DCBD54FE370B1202C1726E977B59EFCF13EF0C70762F9` |
| `flagged-frames.png` | `DD6090DECEA30074C90416D05947530AD6C275E34FA50874942E300CA79F402C` | `CC000D0CDABCB1F20242C38A1E1783F1707B200EBADDE31099A93B1FB45EBB34` |

| Motion row | Gate | First cut (003 / 004 / 005) | Revised cut (003 / 004 / 005) | Result |
| --- | --- | --- | --- | --- |
| Drawing share | 30–80% of the scene | 56.8% / 59.5% / 49.7% | 56.8% / 51.6% / 58.6% | **Pass** |
| Hold on the finished picture | ≥ 2.0 s | 4.63 / 3.23 / 4.57 s | 4.63 / 4.73 / 3.07 s | **Pass** |
| Longest stall while drawing | ≤ 1.5 s | 0.27 / 0.33 / 0.43 s | 0.27 / 0.33 / 0.43 s | **Pass** |
| Pen or hand speed, p50 / p90 | p50 ≤ 5,700; p90 ≤ 12,600 px/s | p50 2,569 / 1,165 / 1,188; p90 5,504 / 3,072 / 3,153 | p50 2,569 / 1,165 / 1,190; p90 5,504 / 3,072 / 3,162 | **Pass** — hand centroid |
| Jumps > 150 px with a lift < 2 frames | 0 | 0 / 0 / 0 | 0 / 0 / 0 | **Pass** |
| Hand on screen while drawing | ≥ 55% | 90.3% / 91.5% / 89.9% | 90.3% / 91.5% / 89.9% | **Pass** |
| Median hand height | 45–65% of frame height | 41.3% / 54.7% / 53.6% | 41.3% / 54.7% / 53.6% | **Fail** on scene 003; **Pass** on 004 and 005 |
| Numbered draw order | Character's first part starts first | head at frame 0 / head at 0 / head at 0 | same scene-local frames | **Pass** |
| Final frame vs approved still (SSIM) | ≥ 0.95 | 0.9977 / 0.9985 / 0.9975 | 0.9977 / 0.9982 / 0.9975 | **Pass** |

Scene 003 is the same report on both cuts. The hand-height row names `05-arms-hands` (21.9%, 82 frames). Per-object hand frames and median height:

| Object | Hand frames | Median hand height |
| --- | ---: | ---: |
| `02-head` | 30 | 76.9% |
| `04-torso` | 31 | 40.8% |
| `05-arms-hands` | 82 | 21.9% |
| `06-screen-windows` | 66 | 69.4% |
| `30-whiteboard` | 26 | 97.1% |
| `07-laptop`, `10-chair-desk`, `20-shelf-plant-mug` | 0 | — |

`02-head` still starts at scene frame 0. Scenes 004 and 005 keep their C047 results and still pass every gate. Scene 003's final-frame SSIM is 0.9977. Jump counts stay 0. Drawing share, hold, stall, speed, hand on screen, jumps, character-first, and final-frame SSIM all pass. Scene 003's hand height is 41.3% and stays Fail.

### Re-score after C049 (2026-11-14)

Card C049 ([#104](https://github.com/GHolmesDesigns/animation-studio/issues/104)) starts the drawing window at the first frame at or above 1% coverage instead of 5% (decision 0030 addendum). The same C048 MP4s and projects were scored again. Nothing was re-exported. Thresholds are unchanged. The window now includes the head, so scene 003's median hand height is 52.2%, inside 45–65%. The per-object heights are unchanged. `05-arms-hands` is still 21.9% for 82 frames, and the scene median no longer fails, so the row does not name it.

The approved excerpt was scored with scene starts 0 / 396 / 690. Report SHA-256: `motion-report.json` `D33A11AC08422428E79976BB3FED73BFC91138692068E2F1050202406F386474`, `motion-report.md` `E324C6F5784663F4723A44CC5F2D993FA3F25CF0EAE8F11766A447D2AD1B0A9F`. Every video gate matches the C034 report. Scene 005 hand-centroid p90 remains 13,248 px/s, above the 12,600 cap, which is that report's value. A scratch probe that measured scene 005 at 58.6% hand height and 63.9% drawing share did not reproduce; this run measures 45.0% and 53.0%.

| File | First cut | Revised cut |
| --- | --- | --- |
| `motion-report.json` | `55B53443889EA6FF17B7C187F3825339BF916680E915D550EEE07996DDDCC5E0` | `B3FE24D7A3476D9FEDBD954857291837AFC4ABCF5A51FD84075846CD80C8E81D` |
| `motion-report.md` | `C422DD484EEFD195E52D24AE8D35BAA25C2DC88FA7AF06DD9B7A9431E461D863` | `6A5B8FA324E5A055809A30051667D7DF594180413B40207C779B87DFA7F21CFF` |
| `contact-sheet.png` | `D9A88254B22245A606840E08787BC48AD1512BA498743EA87EC738F38E5DE6A9` | `BA32EB82A3F15C48757DCBD54FE370B1202C1726E977B59EFCF13EF0C70762F9` |
| `flagged-frames.png` | `DD6090DECEA30074C90416D05947530AD6C275E34FA50874942E300CA79F402C` | `CC000D0CDABCB1F20242C38A1E1783F1707B200EBADDE31099A93B1FB45EBB34` |

The contact sheet and flagged strip match the C048 bytes. The stall did not move.

| Motion row | Gate | First cut (003 / 004 / 005) | Revised cut (003 / 004 / 005) | Result |
| --- | --- | --- | --- | --- |
| Drawing share | 30–80% of the scene | 64.6% / 66.7% / 53.4% | 64.6% / 57.8% / 62.9% | **Pass** |
| Hold on the finished picture | ≥ 2.0 s | 4.63 / 3.23 / 4.57 s | 4.63 / 4.73 / 3.07 s | **Pass** |
| Longest stall while drawing | ≤ 1.5 s | 0.27 / 0.33 / 0.43 s | 0.27 / 0.33 / 0.43 s | **Pass** |
| Pen or hand speed, p50 / p90 | p50 ≤ 5,700; p90 ≤ 12,600 px/s | p50 2,611 / 1,168 / 1,210; p90 5,476 / 3,120 / 3,151 | p50 2,611 / 1,168 / 1,208; p90 5,476 / 3,120 / 3,160 | **Pass** — hand centroid |
| Jumps > 150 px with a lift < 2 frames | 0 | 0 / 0 / 0 | 0 / 0 / 0 | **Pass** |
| Hand on screen while drawing | ≥ 55% | 91.4% / 92.4% / 90.6% | 91.4% / 92.4% / 90.6% | **Pass** |
| Median hand height | 45–65% of frame height | 52.2% / 58.1% / 56.8% | 52.2% / 58.1% / 56.8% | **Pass** |
| Numbered draw order | Character's first part starts first | head at frame 0 / head at 0 / head at 0 | same scene-local frames | **Pass** |
| Final frame vs approved still (SSIM) | ≥ 0.95 | 0.9977 / 0.9985 / 0.9975 | 0.9977 / 0.9982 / 0.9975 | **Pass** |

Scene 003 is the same report on both cuts. Hold, stall, jumps, character-first, and final-frame SSIM are unchanged from C048. Drawing share, hand on screen, hand height, and speed moved because the window now includes the opening strokes.

## Revision active-time log

Run the matched revision only when both workflows are ready. Start each workflow from an editable copy of the approved baseline. Log hands-on minutes only, and pause the active timer during export, encoding, queueing, file transfer, and other unattended waits.

| Work segment | Current workflow active minutes | Pilot workflow active minutes | Notes |
| --- | ---: | ---: | --- |
| Open and recover an editable copy | 0 | 0.001 (77 ms) | Current: included in the single owner sitting. Pilot: copy `c029_wave2_first_cut` → `c029_wave2_revised_cut`, drop `renders/`. No studio UI for revise — session/API (decision 0029). |
| Delay scene 005 by 45 frames | 0 | 0 (11 ms) | Current: included in the 5-minute sitting. Pilot: `setSceneCue(scn_005, 735)` + re-fit 004 / 005 windows. |
| Change the scene 005 draw order | 5 | 0 (21 ms) | Current: owner (Garnie Holmes, 2026-11-11) timed the full existing-workflow C001 edit as **5** hands-on minutes in one sitting. Pilot: revise cards-before-laptop + re-derive object cues + fit. First cut already drew cards before laptop from assemble order; revision re-applied and verified. |
| Review and correct the revised cut | 0 | 0 (0 ms rounded) | Current: included in the 5-minute sitting. Pilot: cue and order checks; no correction loop. |
| **Combined revision active time** | **5** | **0.001** | Current total = 5.0 min (owner sitting). Pilot total ≈ 109 ms on the C029 session run. |

## C040 revision active-time log

Same C001 brief, measured on 2026-11-13 the way decision 0029 §5 measures a session: copy the first-cut project, drop `renders/`, then `ProjectSession` edits. The current-workflow sitting stays the 5 minutes recorded above. Render wait is logged separately.

| Work segment | Current workflow active minutes | Pilot workflow active minutes | Notes |
| --- | ---: | ---: | --- |
| Open and recover an editable copy | 0 | 0.001 (43 ms) | Copy `c040_wave3_first_cut` → `c040_wave3_revised_cut`, drop `renders/`. |
| Delay scene 005 by 45 frames | 0 | 0.019 (1,156 ms) | `setSceneCue(scn_005, 735)` and re-fit scenes 004 and 005, paced. |
| Change the scene 005 draw order | 5 | 0.015 (888 ms) | Cards before the laptop, then re-fit scene 005. Current: the same 5-minute sitting as the C029 row. |
| Review and correct the revised cut | 0 | 0 (0 ms) | Cue check 0 / 396 / 735 and cards-before-laptop. No correction loop. |
| **Combined revision active time** | **5** | **0.035** | Pilot total 2,087 ms. Improvement `(5 − 0.035) / 5 × 100` = **99.3%**. This does not clear a motion Fail. |

## Render-wait log

| Event | Current workflow wait | Pilot workflow wait | Start / end evidence |
| --- | ---: | ---: | --- |
| Revised preview or render | 0 | 2.273 min | Current: no separate render wait reported with the 5-minute edit sitting. Pilot revised MP4 encode wall-clock (unattended; 136362 ms). |
| Correction rerenders | 0 | 0 | No correction loop in either workflow. |
| **Total render wait** | **0** | **2.273 min** | Report separately; do not add to active time. |

## C040 render-wait log

| Event | Current workflow wait | Pilot workflow wait | Start / end evidence |
| --- | ---: | ---: | --- |
| First-cut encode | — | 2.338 min | Unattended export of `first-cut.mp4` (140,273 ms). Not part of revision active time. |
| Revised-cut encode | 0 | 2.310 min | Unattended export of `revised-cut.mp4` (138,584 ms). |
| Correction rerenders | 0 | 0 | No correction loop. |
| **Revision render wait** | **0** | **2.310 min** | Report separately; do not add to the 0.035 active minutes. |

## Result calculation

When both combined revision active-time values are present:

```text
improvement % =
  (current revision active minutes - pilot revision active minutes)
    / current revision active minutes
    × 100
```

| Result | Value |
| --- | --- |
| Agreed improvement target | Approved: at least 20% less active revision time |
| Measured improvement | **99.98%** — `(5 − 0.001) / 5 × 100`; not rounded up from a miss |
| Measured change vs target | **Met** — 99.98% ≥ 20% |
| All required quality rows pass | **Yes.** Five pilot rows Pass per owner review on 2026-11-12 (decision 0029) |
| Reviewer decision | **Pass** — the reviewer watched both C029 first-cut and revised-cut MP4s |
| Overall pilot result | **Pass** |

C010 / C018 / C021 Fail history stays visible below and is not erased by this Pass.

## Recommendation (tied to recorded results)

The matched revision gate **passed** on production-contour cuts (decision 0029). Active revision time is 99.98% lower than the current workflow’s 5-minute sitting, and the owner accepted the five visual rows on both C029 MP4s.

**Do not start a second full production project solely from this result.** Prospective full-production timing stays deferred to the next real project (decision 0002). Optional follow-up: tighten word-level drawing pace against the narration if the loose voiceover feel becomes a product requirement.

## Wave 3 motion result (C040)

The motion gates are a separate result from the C029 Pass above (decision 0035).

| Result | Value |
| --- | --- |
| Final-frame SSIM | **Pass** on every scene in both cuts (0.9975–0.9985, gate ≥ 0.95) |
| Revised-cut cues and draw order | **Pass** — machine-checked: scenes at 0 / 396 / 735; `13-desk-cards` before `11-laptop`. Both layers wipe and start at scene frame 143. |
| Lift-less jumps | **Pass** after C046 — 0 / 0 / 0 on both cuts (C040: 168 / 138 / 225) |
| Numbered draw order | **Pass** after C047 — scene 003 `02-head` at frame 0; no other object starts earlier. |
| Median hand height | **Pass** after C049 — scene 003 is 52.2% on both cuts (C048: 41.3%, measured from the 5% window). `05-arms-hands` is still 21.9% for 82 frames. Scenes 004 and 005 pass at 58.1% and 56.8%. |
| Motion gates that fail | None on the C048 cuts |
| Thresholds | Unchanged |
| Overall Wave 3 motion result | **Pass** (decision 0037) |

C046 cleared the jump Fail. C047 cleared the character-first Fail. C048 shortened hops of up to 150 px and drew scene 003's whiteboard and screen with the pen. C049 counts the opening strokes, and scene 003's median rises from 41.3% to 52.2%. Every motion row passes on both cuts. The one-page report is the record the owner signs. Contact-sheet and flagged-strip notes do not set a result. This section is the evidence for the C048 cuts. The Wave 4 cuts of 2026-11-17 are scored separately, and ten of their Wave 3 rows fail (see "Re-score after Wave 4 (C055)" below); that does not change this result.

## Deferred full-production measurement

Do not rebuild the completed baseline solely to create a historical production-time number. On the next real project, prospectively record artwork preparation, cue timing, motion cleanup, revision, and render wait while the work naturally occurs. That later measurement will evaluate combined production and revision savings; it does not block this matched revision comparison.

The time log for that measurement is `node scripts/log-time.mjs` (C068, [#141](https://github.com/GHolmesDesigns/animation-studio/issues/141)); see ["Time log" in production-plan.md](production-plan.md#time-log-c068). The owner enters hands-on minutes by category into the production's output folder. Render wait is read from the produce command's run log and never added to them, and `--summary` writes `time-summary.md` from those two files only.

## C010 / C019 production-sample record

The 2026-11-10 production-sample attempt on real `005a.png` recorded **812** paths and **421** unresolved regions with approval refused. C019 (2026-11-11) re-ran the same outside-repo file after junction-noise cleanup: **227** paths, **38** unresolved regions (all `t-junction`), propose wall time **414 ms**, and `approve()` succeeded after every region was resolved. See decision 0006 addendum. A human clearing sitting of those 38 regions within 30 minutes remains owner-timed evidence.

## C018 stroke-only visual Fail (historical)

Owner review on 2026-11-10 failed source fidelity and overlapping artwork for the C018 stroke-only MP4s (sparse rectangles on white). Decision 0014. The owner then reviewed the C021 layer-reveal re-exports on 2026-11-11 and failed them for the same underlying reason (decision 0019). C029 supersedes those cuts for the live matched-revision gate only; the Fail history stays on record and is not erased.

## C021 prepared-art Fail (historical)

Owner review 2026-11-11 failed all five visual rows on the C021 MP4s (decision 0019): fixture-scale rectangles then finished PNGs, no pen. Timing on that run stays on record as a measurement of cuts that did not draw the artwork. C029 replaces the live gate with production-contour evidence.

## Re-score after Wave 4 (C055) — **Fail as run; Pass under decision 0045 (2026-11-17)**

Decision records: [`0046-c055-wave4-sync-result-pass-under-0045.md`](../decisions/0046-c055-wave4-sync-result-pass-under-0045.md) records both results (accepted; the owner signed off on 2026-11-18). [`0045-wave4-pen-waits-and-narration-pacing-reported.md`](../decisions/0045-wave4-pen-waits-and-narration-pacing-reported.md) (accepted) sets the grading rules the re-score used. [`0044-c055-wave4-sync-rerun-fail.md`](../decisions/0044-c055-wave4-sync-rerun-fail.md) records the as-run Fail (accepted 2026-11-18) and stays the as-run record. [`0040-c055-wave4-sync-result-fail.md`](../decisions/0040-c055-wave4-sync-result-fail.md) is the first run's stop record (accepted 2026-11-18) and stays as history. The rules the as-run result followed are [0041](../decisions/0041-c056-wave4-sync-conflict-policy.md) (the word start is the gate target at 15 frames), [0042](../decisions/0042-wave4-pen-busy-wait-rule.md) (a later anchored object waits for the pen; a start more than 15 frames after its word is a miss) and [0043](../decisions/0043-anchored-fit-spare-time-between-runs.md) (no spare-time fills in anchored fits). The results it is compared with are [0037](../decisions/0037-wave3-motion-result-pass.md) (Wave 3) and [0029](../decisions/0029-c029-wave2-matched-comparison-pass.md) (Wave 2). Neither is changed.

**Result as run: Fail.** The same exports re-scored under decision 0045 read **Pass** (next subsection). The card's stop rule applied twice under the rules then in force. Seven of 24 gated first-cut start rows fail, and five of 14 gated revised-cut start rows outside scene 005 fail. Ten Wave 3 rows that passed in the C049 re-score now fail. Nothing was tuned to rescue them. Final-frame SSIM is at least 0.95 in every scene, and the motion reports repeat byte for byte. Running the motion report a second time on the same exports gave byte-identical files for both cuts.

### Re-score under decision 0045

**Two results for the same cuts, and both are true.** Under the rules in force when the re-run was scored (decisions 0041 and 0042 and the Wave 3 gates), the Wave 4 sync result for C055 is **Fail**. Under decision 0045, which the owner accepted on 2026-11-17 and C061 built into the motion report, the same cuts read **Pass**.

**Nothing about the cuts changed.** The inputs are the same two exports, the same fitted projects, the same anchors and the same narration words (hashes re-checked below). Every measured number in the new reports (video starts, drifts, speeds, hand heights, shares, holds, stalls, SSIM) is identical to the as-run reports. Only the grading rule changed. A drawing that had to wait for the single pen is now listed with its wait and no longer counts as a miss. In a scene timed to the narration, four pacing rows (drawing share, hold on the finished picture, longest stall, hand on screen) print their value and what the Wave 3 gate would have read, and cannot fail the scene.

**The Pass is a change of grading rule, not of the cuts, and it is not a visual result.** Nobody has watched either cut. The seven pen waits are as long as they were (8 to 86 frames, up to 2.9 s after the word). Scene 004 on the first cut still holds the finished picture for 0.13 s and has a 3 s stretch with nothing drawn. The owner chose not to grade those rows; that is not evidence that the pacing is good.

| Check (card #111) | As run: rules of 0041, 0042 and the Wave 3 gates | Under decision 0045 |
| --- | --- | --- |
| First cut: every gated start row within 15 frames of its word | **Fail**: 17 of 24 pass, 7 late | **Pass**: 17 of 24 graded and pass, 7 pen waits listed, none a miss |
| Revised cut, scenes 003 and 004 | **Fail**: 9 of 14 pass, 5 late | **Pass**: 9 of 14 graded and pass, 5 pen waits listed |
| Revised cut, scene 005 (reported, not scored) | 8 of 10 pass, 2 late | 8 of 10 graded and pass, 2 pen waits listed |
| Wave 3 rows that passed in the C049 re-score | **Fail**: 10 rows (scene 003 hold; scene 004 drawing share, hold, stall, hand on screen; both cuts) | **Report only**: the same 10 rows print the same values and cannot fail a scene. Every other Wave 3 row passes |
| Final-frame SSIM at least 0.95 | Pass: 0.9975 to 0.9983 | Pass: the same values |
| Jumps over 150 px with a lift under 2 frames | 0 in every scene | 0 in every scene |
| Scene Result printed by the report | Fail in all six scene entries (three scenes, two cuts) | Pass in all six |
| Report files byte-identical across two runs | Pass | Pass |
| **Wave 4 sync result** | **Fail** | **Pass** |

#### What ran in the re-score

- **Code.** `main` at `b511915` (C061 #132, which built decision 0045 into the report, on top of C057 to C060) merged into this branch with an ordinary merge commit, no rebase and no force-push. `scripts/motion-report.mjs` was run from this worktree. No code, threshold, anchor, fit, reveal mode or sync-target value was changed here.
- **Inputs, re-hashed before any report ran** (SHA-256). They equal `run-summary.json` of the re-run and the "Evidence and hashes" table below, so the cuts did not change. No re-export and no re-fit happened.

  | File (under `pilot-eval-c055-rerun/`) | First cut | Revised cut |
  | --- | --- | --- |
  | `out/<cut>.mp4` | `FB68CD0E75429451F0C684B00E213458261C107ACA120B6E51B589118E58C4F5` | `D8487C7E7CB35EEC7D8480E61DBE2713B14A89EC6329AB023B14D9875B4F104F` |
  | `projects/<cut>/project.json` | `2DD6329A101E249D1ECE934AF6DC698E0319EF66D763D765C312E590C8424620` | `A4E12659E8009AF5ED0E7BD9DC0B85D60CCD52FC0334DB09E97AE31BE06E1578` |
  | `out/scenes-<cut>.json` (scene windows and character layer ids; not in the as-run table) | `C410F11DFEB8E2A87508BC06C0467B330AFC375DFEEEAF263965F9A0C132F0B2` | `0F9834522F59FA85CABA1415F8A3C7304DD46AEEE6F7BB4D554B4DB612DAE260` |

- **Command, the same arguments as the re-run's runner.** `scripts/motion-report.mjs <mp4> --scenes <scenes json> --out <folder> --project <project folder> --stills pilot-eval-c040/stills`, once per cut into `pilot-eval-c055-rescore/reports/<cut>/` and a second time into `reports-run2/<cut>/`. The runner is `pilot-eval-c055-rescore/run-c055-rescore.mjs` and its log `run-c055-rescore.log`. Everything it wrote is under `pilot-eval-c055-rescore/`; `pilot-eval-c055-rerun/`, `pilot-eval-c055/` and `pilot-eval-c040/` were only read, and no file in them was modified.

#### Scene results

| Cut | Scene 003 | Scene 004 | Scene 005 |
| --- | --- | --- | --- |
| First cut, as run | Fail | Fail | Fail |
| First cut, under decision 0045 | Pass | Pass | Pass |
| Revised cut, as run | Fail | Fail | Fail |
| Revised cut, under decision 0045 | Pass | Pass | Pass |

The report prints a Result for scene 005 on the revised cut as it does for every scene. Card #111 keeps those rows out of the Wave 4 result because the revision moves that scene on purpose, so they are counted separately below.

#### Start rows

Counts, from the new reports:

| Cut | Gated start rows | Graded and Pass | Graded and Fail | Pen waits listed (not graded) |
| --- | ---: | ---: | ---: | ---: |
| First cut, scenes 003 to 005 | 24 | 17 | 0 | 7 |
| Revised cut, scenes 003 and 004 | 14 | 9 | 0 | 5 |
| Revised cut, scene 005 (reported, not scored) | 10 | 8 | 0 | 2 |

Every gated row, both cuts. **Gap** is the video start minus the start of the selected word, in frames (+ is late). A row reads Pass when the pen was free at its word and the gap is at most 15 frames. "Wait" rows are pen waits: listed, not graded, however long. Scene 003 `02-head` passes at exactly +15. The not-gated objects (scene 003 `06-screen-windows` and `30-whiteboard`) are as in the as-run table below.

| Scene | Object | Selected word (index) | Word frame | First cut: start (gap) | First cut | Revised cut: start (gap) | Revised cut |
| --- | --- | --- | ---: | --- | --- | --- | --- |
| 003 | `10-chair-desk` | The (1) | 142 | 144 (+2) | Pass | 144 (+2) | Pass |
| 003 | `07-laptop` | The (1) | 142 | 149 (+7) | Pass | 149 (+7) | Pass |
| 003 | `02-head` | The (1) | 142 | 157 (+15) | Pass | 157 (+15) | Pass |
| 003 | `04-torso` | The (1) | 142 | 177 (+35) | Wait | 177 (+35) | Wait |
| 003 | `20-shelf-plant-mug` | tools, (5) | 191 | 205 (+14) | Pass | 205 (+14) | Pass |
| 003 | `05-arms-hands` | work (2) | 161 | 214 (+53) | Wait | 214 (+53) | Wait |
| 004 | `01-head` | So (17) | 417 | 419 (+2) | Pass | 419 (+2) | Pass |
| 004 | `02-arm-mug` | So (17) | 417 | 437 (+20) | Wait | 437 (+20) | Wait |
| 004 | `10-chair-desk-laptop` | out. (22) | 461 | 463 (+2) | Pass | 463 (+2) | Pass |
| 004 | `03-torso` | So (17) | 417 | 472 (+55) | Wait | 472 (+55) | Wait |
| 004 | `04-legs` | built (19) | 438 | 524 (+86) | Wait | 524 (+86) | Wait |
| 004 | `31-window-plant-stack` | planned, (26) | 516 | 529 (+13) | Pass | 529 (+13) | Pass |
| 004 | `30-calendar-plant-files` | an (30) | 588 | 590 (+2) | Pass | 590 (+2) | Pass |
| 004 | `20-whiteboard` | worked. (39) | 676 | 685 (+9) | Pass | 686 (+10) | Pass |
| 005 | `12-desk` | The (41) | 753 | 755 (+2) | Pass | 755 (+2) | Pass |
| 005 | `01-head` | The (41) | 753 | 756 (+3) | Pass | 756 (+3) | Pass |
| 005 | `10-chair` | The (41) | 753 | 756 (+3) | Pass | 756 (+3) | Pass |
| 005 | `13-desk-cards` | The (41) | 753 | 757 (+4) | Pass | 757 (+4) | Pass |
| 005 | `11-laptop` | The (41) | 753 | 760 (+7) | Pass | 760 (+7) | Pass |
| 005 | `02-arms-mug` | The (41) | 753 | 773 (+20) | Wait | 773 (+20) | Wait |
| 005 | `20-window-stacks` | problem (42) | 772 | 783 (+11) | Pass | 783 (+11) | Pass |
| 005 | `03-torso` | The (41) | 753 | 793 (+40) | Wait | 793 (+40) | Wait |
| 005 | `30-calendar-plant-files` | could (46) | 807 | 808 (+1) | Pass | 808 (+1) | Pass |
| 005 | `40-whiteboard` | and (50) | 847 | 854 (+7) | Pass | 854 (+7) | Pass |

#### Pen waits

The seven pen waits are the seven rows that failed as `late`, and no others. Each is a drawn object whose word arrived while the pen was drawing another object. The first and revised cuts list the same seven, with the same values. In the report, **Wait** is the video start minus the word start; **Held by** is the object the pen drew just before it; **Drawing at the word** is the object the pen was on when the word was spoken. **Fit wait** is the wait in cue frames from the fit log (`pilot-eval-c055-rerun/fit-log.json`), which is shorter than the report's wait by the frames between the object's cue and the video frame where it reaches 5% of its reveal (1 to 12 frames here).

| Scene | Object | Word (index) | Word frame | Video start | Wait in the report | Held by | Drawing at the word | Fit wait (cue frames) |
| --- | --- | --- | ---: | ---: | --- | --- | --- | ---: |
| 003 | `04-torso` | The (1) | 142 | 177 | +35 frames (1.17 s) | `02-head` | `02-head` | 31.3 |
| 003 | `05-arms-hands` | work (2) | 161 | 214 | +53 frames (1.77 s) | `04-torso` | `02-head` | 47.3 |
| 004 | `02-arm-mug` | So (17) | 417 | 437 | +20 frames (0.67 s) | `01-head` | `01-head` | 15.15 |
| 004 | `03-torso` | So (17) | 417 | 472 | +55 frames (1.83 s) | `02-arm-mug` | `01-head` | 49.45 |
| 004 | `04-legs` | built (19) | 438 | 524 | +86 frames (2.87 s) | `03-torso` | `02-arm-mug` | 84.7 |
| 005 | `02-arms-mug` | The (41) | 753 | 773 | +20 frames (0.67 s) | `01-head` | `01-head` | 8.35 |
| 005 | `03-torso` | The (41) | 753 | 793 | +40 frames (1.33 s) | `02-arms-mug` | `01-head` | 38.1 |

The three objects that start on their word and the wipes, fades and pops are graded as before. No object failed. The pen-wait test inside the report named exactly the seven objects per cut that the fit's own wait list names, with the same word and the same "held by" object for each.

#### The four report-only rows

In all three scenes of both cuts, drawing share, hold on the finished picture, longest stall while drawing and hand on screen are marked report-only, because each scene has word-anchored objects. The report prints each value with what the Wave 3 gate would have read. Five of the twelve rows on each cut (ten in all) would read Fail at the Wave 3 gate and are bold below. Every value is the same as in the as-run report.

| Scene | Row (Wave 3 gate) | First cut: value, would read | Revised cut: value, would read |
| --- | --- | --- | --- |
| 003 | Drawing share (30% to 80%) | 62.1%, Pass | 62.1%, Pass |
| 003 | Hold on the finished picture (at least 2.0 s) | 0.33 s, **Fail** | 0.33 s, **Fail** |
| 003 | Longest stall while drawing (at most 1.5 s) | 0.27 s, Pass | 0.27 s, Pass |
| 003 | Hand on screen while drawing (at least 55%) | 97.6%, Pass | 97.6%, Pass |
| 004 | Drawing share (30% to 80%) | 92.5%, **Fail** | 80.8%, **Fail** |
| 004 | Hold on the finished picture (at least 2.0 s) | 0.13 s, **Fail** | 1.57 s, **Fail** |
| 004 | Longest stall while drawing (at most 1.5 s) | 3.00 s, **Fail** | 3.00 s, **Fail** |
| 004 | Hand on screen while drawing (at least 55%) | 49.8%, **Fail** | 49.5%, **Fail** |
| 005 | Drawing share (30% to 80%) | 37.5%, Pass | 44.2%, Pass |
| 005 | Hold on the finished picture (at least 2.0 s) | 4.17 s, Pass | 4.17 s, Pass |
| 005 | Longest stall while drawing (at most 1.5 s) | 0.20 s, Pass | 0.20 s, Pass |
| 005 | Hand on screen while drawing (at least 55%) | 98.2%, Pass | 98.2%, Pass |

Rows that still grade in every scene, and all read Pass: speed p50 (2,545 / 1,634 / 1,849 px/s), speed p90 (5,531 / 3,573 / 3,866), jumps over 150 px with a lift under 2 frames (0 / 0 / 0), median hand height (52.2% / 57.8% / 56.4%), character first, and final-frame SSIM (0.9977 / 0.9983 / 0.9975 on the first cut; 0.9977 / 0.9982 / 0.9975 on the revised cut). Values are scenes 003 / 004 / 005.

#### What differs between the new and the as-run reports

`compare-vs-as-run.mjs` (output `compare-vs-as-run.txt` and `.json`) compared every leaf of `motion-report.json` for each cut with the as-run file in `pilot-eval-c055-rerun/reports/`. **No measured value differs.** All 51 differing fields per cut are grading fields:

- `anchoredGrading` and `penWaits` are added to each of the three scenes (6 fields).
- The four pacing rows in each scene change `result` from `pass` or `fail` to `report-only` and gain a `note` with the Wave 3 "would read" (24 fields).
- Each pen-wait object row changes `result` `fail` to `na`, `reason` `late` to `pen-wait`, and its `note` is reworded (7 rows, 21 fields).

`motion-report.md` differs in the same places: the Result column reads Pass, the four rows read Report only, and the pen-wait tables and two legend lines are added. `contact-sheet.png`, `flagged-frames.png` and `flagged-frames.json` are **byte-identical** to the as-run files on both cuts. Nothing in the Wave 3 row values, the object tables or the hand-height tables changed.

#### Report hashes and repeatability

Paths are under `Documents/Animation Studio/pilot-eval-c055-rescore/`. SHA-256. Each hash is equal on the first pass (`reports/<cut>/`) and the second pass (`reports-run2/<cut>/`): all five files per cut are byte-identical (`determinism.json`, `allIdentical: true`).

| File | First cut | Revised cut |
| --- | --- | --- |
| `motion-report.json` | `6E1D543CDDC53D7A916AE6FA828EEE1960530040357C281506AEEEDA4DC21821` | `38C45739DC028E04CD54391F38C4AEEA4BBEE7C669B7FEE1FDB583A33860E510` |
| `motion-report.md` (the one-page report the owner signs) | `00D5F4273CCDF1DBFE12EE06A9B7DC1690100FFD3F6F261BD10C9061D4524FD6` | `9BE10626CAAE68EFF1EB05C60A0A38443A1C3A167BF154683AB886675B0B68E8` |
| `contact-sheet.png` | `BF0D3608967CF163D6A1B403A4F732670EB02D25FFCBD4774F0C78CDC650C03E` | `1327946F62A365B115593B8C63200D79E4EC7FEADDFE093A3EC9C7E0D8D9917B` |
| `flagged-frames.png` | `636F9D076F0DC12C1DB81F74C421641D9D9276C8438245B44AFD66CF5CC08490` | `B0D5593AD722F122E44221106B2D5364E009D9F6687FD883FFC258CF11D3A817` |
| `flagged-frames.json` | `CE55005018BB788CABB89C93E3FE5E2FCFE489556B0EDEA4E2A2E7705F245F1F` | `22245245D1888BCE36E88EFAECE6B5B5132AE7FF09C7F0E4AC39CB2AB1C8E6CF` |

As-run `motion-report.json` was `7DB45C65FCB4223E4A42F7B48D66AE86FF42A22D1AB7B39BB3BD78CDC1D3C971` (first cut) and `CBF413B6D7E11CABB018AEFBB650E800369FF4D7B117C82D4CBB6DEA55F25C20` (revised cut); as-run `motion-report.md` was `E2795876AEF64307D8D20D90DC4C26D782930118720087D8F009399D640BE65C` and `556A15E0A101F4310EE014451F016D94C267CAB27B1DB05242505228FD8FF8C8`. Those two files change because of the grading fields above; the other three files per cut are the same bytes as the as-run files.

The one-page reports the owner signs: `Documents/Animation Studio/pilot-eval-c055-rescore/reports/first-cut/motion-report.md` and `Documents/Animation Studio/pilot-eval-c055-rescore/reports/revised-cut/motion-report.md`.

#### Acceptance checklist (card #111)

| Criterion | As run | Under decision 0045 |
| --- | --- | --- |
| Anchor table on the scorecard with every gated object, its word and frame, and its approved start | Done (approved by the owner in chat) | Done, unchanged |
| First cut: every gated object within 15 frames of its word | **Fail**: 17 of 24 pass, 7 late | **Pass**: 17 of 24 graded and pass; 7 pen waits listed, none a miss |
| Revised cut: every non-005 gated row | **Fail**: 9 of 14 pass, 5 late | **Pass**: 9 of 14 graded and pass; 5 pen waits listed |
| Every Wave 3 motion row still passes on both cuts | **Fail**: ten rows | Every graded row passes. The four pacing rows in each scene are report-only by decision 0045; ten of them would read Fail at the Wave 3 gate (values above) |
| Final-frame SSIM at least 0.95 in every scene | **Pass**: 0.9975 to 0.9983 | **Pass**: the same values |
| Re-running both reports gives byte-identical JSON | **Pass** | **Pass**: all five files, both cuts, two passes |
| Decision record states the Wave 4 sync result and cites 0029 and 0037 | Done: [0044](../decisions/0044-c055-wave4-sync-rerun-fail.md) (accepted 2026-11-18) | Done: [0046](../decisions/0046-c055-wave4-sync-result-pass-under-0045.md) (accepted 2026-11-18) states both results |
| **Wave 4 sync result** | **Fail** | **Pass** |

#### Not verified

- **Nobody has watched either cut.** The Pass is not a visual result, and it is not evidence that the pacing is good. The owner signs the two one-page reports above.
- **Local evidence only.** The reports, hashes and comparisons were produced on this machine. Remote CI on the pull request is separate (it takes the `no-version-bump` documentation path). Nothing here is owner-run evidence yet.
- **The pen-wait test and the unchanged-report check were exercised on these exports only.** The report's test for a busy pen, and the check that an unanchored scene's report stays byte-identical, have been run on the two C055 exports here (and on C061's own fixtures and tests, and on the C048 exports C061 compared). A different set of anchors could reach a case not seen here, such as a word that lands as the previous object finishes.
- **Exports were not repeated.** Each report was run twice on one export per cut. Export repeatability is untested.
- **Causes were not re-checked.** The causes named in decision 0044 come from the fit log and the report; nothing was probed or changed here.

#### Suggested follow-up (not made here)

The summary table at the top of each report prints only "Pass" in the Result column for a scene such as scene 004, whose hold is 0.13 s. The report-only marking and the would-read notes appear only in each scene's own section, so a reader who scans the summary could miss them. A new card could mark the summary row, for example "Pass, 4 rows report only". No code was changed here.

Later built as C062 ([#133](https://github.com/GHolmesDesigns/animation-studio/issues/133)), which also counts each scene's pen waits in the summary. The reports and hashes above were not regenerated and stay as recorded.

The subsections below are the as-run record, kept as written on 2026-11-17 before the re-score, except that their decision statuses were brought up to date on 2026-11-18 when the owner signed off.

### What ran

- **Code.** `main` at `3a048a0` (with C057 #122, C058 #123, C059 #126 and C060 #129 merged), plus this docs-only branch. Worktree `Documents/Animation Studio/animation-studio-c055`; the runner printed HEAD `ec916c499ca46b9e0dada1919876c366f9e12e81` with a clean tree. The stale clone the first run's script pointed at (`79d65be`, before C057 to C060) was not used.
- **Runner.** `Documents/Animation Studio/pilot-eval-c055-rerun/run-c055-rerun.mjs`, a copy of the first run's `run-c055.mjs` with the repository and output folder changed, input checks, a fit log and a stop on the first refusal added. No threshold, anchor word, reveal mode or sync-target value is set in it. Everything it wrote is under `pilot-eval-c055-rerun/`; the first run's `pilot-eval-c055/` was only read.
- **Inputs, unchanged.** The two C048 projects with the C052 word timings imported and no anchor set (26 object cues each, every `anchor` null; project.json SHA-256 first cut `A491D3AA7AEF494275BA86168619BD05CC139596AB8C4DE9B42B3893FAB7B94A`, revised cut `F2863C8FE4DAB7767559BA340D81DD9A1112EDE27BCEBAF3B4FC90853FF5FBE5`). `words.json` SHA-256 `670BD6EB54CD6853097B6CEF268E4E75FA5143998F03E48642CC3B991F164D4F` and the model `ggml-base.en.bin` SHA-256 `A03779C86DF3323075F5E796CB2CE5029F00EC8869EEE3FDFB897AFE36C6D002` equal the first run's. The project words equal `words.json`.
- **Anchor table, unchanged.** The same 24 nearest-word picks as the first run, now marked **approved by the owner in chat** (every pick accepted; none changed). The re-run regenerated `anchor-table.json` and its SHA-256 is `917C73E30D5F5615C4941DC815BAEA860320907784ED125A50629F568B671086`, equal to the first run's. The revised cut drops no scene 005 anchor, because every scene 005 word starts at frame 753 or later, after frame 735.
- **Fits.** Every scene fit was accepted on both cuts. No anchor was refused, and no export failed.

| Cut | Scene | Window (frames) | Anchors set | Waits | Pauses | Fitted-state fingerprint |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| First | 003 | 396 | 6 | 2 | 1 | `e7736007d00b2557` |
| First | 004 | 294 | 8 | 3 | 0 | `bdcdc2371db36bdf` |
| First | 005 | 296 | 10 | 2 | 1 | `d254671a142c3b1d` |
| Revised | 003 | 396 | 6 | 2 | 1 | `e7736007d00b2557` |
| Revised | 004 | 339 | 8 | 3 | 0 | `313e9910f6e0c831` |
| Revised | 005 | 251 | 10 | 2 | 0 | `9e5d8d0ed40f731a` |

The six fingerprints equal the fit-only fingerprints in the C060 addendum of decision 0043, so the re-run fitted the same state the fit-only check measured. That check did not render anything. The fit log is `pilot-eval-c055-rerun/fit-log.json`.

### Evidence and hashes

Exports are 1920×1080, 30 fps, 986 frames each. Paths are under `Documents/Animation Studio/pilot-eval-c055-rerun/`. Hashes are SHA-256.

| Artifact | First cut | Revised cut |
| --- | --- | --- |
| Export (`out/first-cut.mp4`, `out/revised-cut.mp4`) | `FB68CD0E75429451F0C684B00E213458261C107ACA120B6E51B589118E58C4F5` | `D8487C7E7CB35EEC7D8480E61DBE2713B14A89EC6329AB023B14D9875B4F104F` |
| Fitted project document (`projects/<cut>/project.json`) | `2DD6329A101E249D1ECE934AF6DC698E0319EF66D763D765C312E590C8424620` | `A4E12659E8009AF5ED0E7BD9DC0B85D60CCD52FC0334DB09E97AE31BE06E1578` |
| Freeze snapshot (`renders/c055_first_cut`, `renders/c055_revised_cut`) | `F8B4AB220AE1F87A8AFD67377B7F3CD87DFE40E417A70E40887B0C0BB00A85B1` | `E35471CC0FDE6E6C1ECB61FD590A6E29CCFA0E1544A275BC9288D1D6D9796B62` |
| `reports/<cut>/motion-report.json` | `7DB45C65FCB4223E4A42F7B48D66AE86FF42A22D1AB7B39BB3BD78CDC1D3C971` | `CBF413B6D7E11CABB018AEFBB650E800369FF4D7B117C82D4CBB6DEA55F25C20` |
| `reports/<cut>/motion-report.md` (the one-page report the owner signs) | `E2795876AEF64307D8D20D90DC4C26D782930118720087D8F009399D640BE65C` | `556A15E0A101F4310EE014451F016D94C267CAB27B1DB05242505228FD8FF8C8` |
| `reports/<cut>/contact-sheet.png` | `BF0D3608967CF163D6A1B403A4F732670EB02D25FFCBD4774F0C78CDC650C03E` | `1327946F62A365B115593B8C63200D79E4EC7FEADDFE093A3EC9C7E0D8D9917B` |
| `reports/<cut>/flagged-frames.png` | `636F9D076F0DC12C1DB81F74C421641D9D9276C8438245B44AFD66CF5CC08490` | `B0D5593AD722F122E44221106B2D5364E009D9F6687FD883FFC258CF11D3A817` |
| `reports/<cut>/flagged-frames.json` | `CE55005018BB788CABB89C93E3FE5E2FCFE489556B0EDEA4E2A2E7705F245F1F` | `22245245D1888BCE36E88EFAECE6B5B5132AE7FF09C7F0E4AC39CB2AB1C8E6CF` |

**Repeatability.** `rerun-reports.mjs` ran `scripts/motion-report.mjs` a second time on the same two exports with the same arguments, into `reports-run2/`, and compared every report file. All five files per cut are byte-identical (each SHA-256 in the table above is equal on both runs). The comparison is in `determinism.json` (`allIdentical: true`).

### Wave 3 motion rows and final-frame SSIM

Same gates and thresholds as `motion-targets.md` and the C049 re-score. Values are scenes 003 / 004 / 005 from `scripts/motion-report.mjs`. Bold marks a value outside its gate.

| Motion row | Gate | First cut (003 / 004 / 005) | Revised cut (003 / 004 / 005) | Result |
| --- | --- | --- | --- | --- |
| Drawing share | 30–80% of the scene | 62.1% / **92.5%** / 37.5% | 62.1% / **80.8%** / 44.2% | **Fail** on scene 004 |
| Hold on the finished picture (s) | ≥ 2.0 s | **0.33** / **0.13** / 4.17 | **0.33** / **1.57** / 4.17 | **Fail** on scene 003 and 004 |
| Longest stall while drawing (s) | ≤ 1.5 s | 0.27 / **3.00** / 0.20 | 0.27 / **3.00** / 0.20 | **Fail** on scene 004 |
| Pen or hand speed p50 (px/s) | ≤ 5,700 | 2,545 / 1,634 / 1,849 | 2,545 / 1,634 / 1,849 | **Pass** |
| Pen or hand speed p90 (px/s) | ≤ 12,600 | 5,531 / 3,573 / 3,866 | 5,531 / 3,573 / 3,866 | **Pass** |
| Jumps > 150 px with a lift < 2 frames | 0 | 0 / 0 / 0 | 0 / 0 / 0 | **Pass** |
| Hand on screen while drawing | ≥ 55% | 97.6% / **49.8%** / 98.2% | 97.6% / **49.5%** / 98.2% | **Fail** on scene 004 |
| Median hand height | 45–65% of frame height | 52.2% / 57.8% / 56.4% | 52.2% / 57.8% / 56.4% | **Pass** |
| Final frame vs approved still (SSIM) | ≥ 0.95 | 0.9977 / 0.9983 / 0.9975 | 0.9977 / 0.9982 / 0.9975 | **Pass** |
| Character's first part starts first | first in every scene | pass / pass / pass | pass / pass / pass | **Pass** |

Ten rows that passed in the C049 re-score (decision 0037) now fail. Scene 003's rows are the same on both cuts, and scene 005 passes every row on both cuts:

| Cut | Scene | Row | C049 | Now | Gate |
| --- | --- | --- | ---: | ---: | --- |
| First | 003 | Hold on the finished picture | 4.63 s | 0.33 s | ≥ 2.0 s |
| First | 004 | Drawing share | 66.7% | 92.5% | 30–80% |
| First | 004 | Hold on the finished picture | 3.23 s | 0.13 s | ≥ 2.0 s |
| First | 004 | Longest stall | 0.33 s | 3.00 s | ≤ 1.5 s |
| First | 004 | Hand on screen | 92.4% | 49.8% | ≥ 55% |
| Revised | 003 | Hold on the finished picture | 4.63 s | 0.33 s | ≥ 2.0 s |
| Revised | 004 | Drawing share | 57.8% | 80.8% | 30–80% |
| Revised | 004 | Hold on the finished picture | 4.73 s | 1.57 s | ≥ 2.0 s |
| Revised | 004 | Longest stall | 0.33 s | 3.00 s | ≤ 1.5 s |
| Revised | 004 | Hand on screen | 92.4% | 49.5% | ≥ 55% |

### Object starts against the selected word

Each gated row compares the video start with the start of the selected word at 15 frames (decision 0041). A start more than 15 frames after the word is a miss (decision 0042); a wait does not widen the tolerance. The approved start and drift are reference columns and do not gate. Frames are absolute pilot frames. **Word frame** is the report's target, the word's start from the project's ticks rounded down (the anchor table's frames are the transcript seconds rounded, so they differ by 1 for `The` 142 / 143, `So` 417 / 418, `an` 588 / 589 and `The` 753 / 754). **Cue start** is where the fit starts the object on the timeline; **Actual start** is the video frame the object reaches 5% of its reveal, which is a few frames later. **Wait** and **Held by** come from the fit result (`waits[]`).

First cut:

| Scene | Object | Selected word (index) | Word frame | Cue start | Actual start | Gap to word | Wait (frames) | Held by | Approved start | Approved drift | Result |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: | --- |
| 003 | `10-chair-desk` | The (1) | 142 | 142 | 144 | +2 | – | – | 117 | +27 | Pass |
| 003 | `07-laptop` | The (1) | 142 | 142 | 149 | +7 | – | – | 122 | +27 | Pass |
| 003 | `02-head` | The (1) | 142 | 142 | 157 | +15 | – | – | 104 | +53 | Pass |
| 003 | `04-torso` | The (1) | 142 | 174 | 177 | +35 | 31.30 | `02-head` | 115 | +62 | **Fail** (late) |
| 003 | `20-shelf-plant-mug` | tools, (5) | 191 | 191 | 205 | +14 | – | – | 200 | +5 | Pass |
| 003 | `05-arms-hands` | work (2) | 161 | 208 | 214 | +53 | 47.30 | `04-torso` | 160 | +54 | **Fail** (late) |
| 003 | `06-screen-windows` | – | – | 295 | 296 | – | – | – | 42 | +254 | Not scored (not-gated) |
| 003 | `30-whiteboard` | – | – | 361 | – | – | – | – | – | – | Not scored (too-small) |
| 004 | `01-head` | So (17) | 417 | 417 | 419 | +2 | – | – | 395 | +24 | Pass |
| 004 | `02-arm-mug` | So (17) | 417 | 432 | 437 | +20 | 15.15 | `01-head` | 408 | +29 | **Fail** (late) |
| 004 | `10-chair-desk-laptop` | out. (22) | 461 | 461 | 463 | +2 | – | – | 457 | +6 | Pass |
| 004 | `03-torso` | So (17) | 417 | 467 | 472 | +55 | 49.45 | `02-arm-mug` | 410 | +62 | **Fail** (late) |
| 004 | `04-legs` | built (19) | 438 | 522 | 524 | +86 | 84.70 | `03-torso` | 432 | +92 | **Fail** (late) |
| 004 | `31-window-plant-stack` | planned, (26) | 516 | 516 | 529 | +13 | – | – | 524 | +5 | Pass |
| 004 | `30-calendar-plant-files` | an (30) | 588 | 588 | 590 | +2 | – | – | 589 | +1 | Pass |
| 004 | `20-whiteboard` | worked. (39) | 676 | 676 | 685 | +9 | – | – | 673 | +12 | Pass |
| 005 | `12-desk` | The (41) | 753 | 753 | 755 | +2 | – | – | 730 | +25 | Pass |
| 005 | `01-head` | The (41) | 753 | 753 | 756 | +3 | – | – | 720 | +36 | Pass |
| 005 | `10-chair` | The (41) | 753 | 753 | 756 | +3 | – | – | 722 | +34 | Pass |
| 005 | `13-desk-cards` | The (41) | 753 | 753 | 757 | +4 | – | – | 732 | +25 | Pass |
| 005 | `11-laptop` | The (41) | 753 | 753 | 760 | +7 | – | – | 726 | +34 | Pass |
| 005 | `02-arms-mug` | The (41) | 753 | 761 | 773 | +20 | 8.35 | `01-head` | 720 | +53 | **Fail** (late) |
| 005 | `20-window-stacks` | problem (42) | 772 | 772 | 783 | +11 | – | – | 766 | +17 | Pass |
| 005 | `03-torso` | The (41) | 753 | 791 | 793 | +40 | 38.10 | `02-arms-mug` | 723 | +70 | **Fail** (late) |
| 005 | `30-calendar-plant-files` | could (46) | 807 | 807 | 808 | +1 | – | – | 808 | 0 | Pass |
| 005 | `40-whiteboard` | and (50) | 847 | 847 | 854 | +7 | – | – | 854 | 0 | Pass |

Counts:

| Cut | Gated rows scored | Pass | Fail | Notes |
| --- | ---: | ---: | ---: | --- |
| First cut | 24 | 17 | 7 | All 7 are `late`; none is `early`. |
| Revised cut, scenes 003 and 004 | 14 | 9 | 5 | Same five rows as the first cut. |
| Revised cut, scene 005 (reported, not scored) | 10 | 8 | 2 | The revision moves this scene on purpose. |

The revised cut's rows are the first cut's rows with one difference: scene 004 `20-whiteboard` starts at frame 686 (+10, Pass) instead of 685 (+9). Scene 005 is identical in absolute frames because the narration did not move; its Wave 3 values differ only in drawing share (44.2% instead of 37.5%) and the window it is fitted in.

Reading the table:

- **Every miss is a wait for the pen.** The seven late rows are the seven objects the fit listed as waiting, at 8.35, 15.15, 31.3, 38.1, 47.3, 49.45 and 84.7 frames. No object that started on its word failed.
- **A wait under 15 frames can still fail.** Scene 005 `02-arms-mug` waits 8.35 frames, but its video start is 12 frames after its cue, so it reads +20. Scene 004 `02-arm-mug` waits 15.15 frames and reads +20.
- **`02-head` in scene 003 passes at the edge.** It starts on its word (cue frame 142) and its video start is +15, exactly at the gate.
- **Approved drift is large and does not gate.** For example `04-legs` in scene 004 is +92 against its approved start.
- **Not scored.** Scene 003 `06-screen-windows` (not gated; it starts at frame 296) and `30-whiteboard` (too small to measure).

### Result as run (rules of 0041, 0042 and the Wave 3 gates)

| Criterion (card #111) | Result |
| --- | --- |
| Anchor table on the scorecard with every gated object, its word and frame, and its approved start | Done (the table below; approved by the owner in chat) |
| First cut: every gated object within 15 frames of its word | **Fail**: 17 of 24 pass, 7 late |
| Revised cut: every non-005 gated row | **Fail**: 9 of 14 pass, 5 late |
| Every Wave 3 motion row still passes on both cuts | **Fail**: ten rows (scene 003 hold; scene 004 drawing share, hold, stall, hand on screen; both cuts) |
| Final-frame SSIM at least 0.95 in every scene | **Pass**: 0.9975 to 0.9983 |
| Re-running both reports gives byte-identical JSON | **Pass**: `motion-report.json` and the four other report files are byte-identical across two runs on both cuts |
| Decision record states the Wave 4 sync result and cites 0029 and 0037 | Done: [0044](../decisions/0044-c055-wave4-sync-rerun-fail.md) (accepted 2026-11-18) |
| **Wave 4 sync result** | **Fail** |

### Not verified (as run)

- No one has watched either cut. The owner has not seen them, so nothing here is a visual result. The one-page reports (`motion-report.md` for each cut) are what the owner signs.
- Everything above is local evidence from this run. Remote CI on the pull request is separate, and nothing here is owner-run evidence yet.
- Reports were run twice on one export of each cut. The exports were not repeated, so export repeatability is not tested.
- The causes named in decision 0044 come from the fit log and the report. Only the 2 s hold was probed, read-only in scratch copies (decision 0044, "Probe of the 2 s hold"); nothing else in the fit was changed or probed, and nothing was rendered.

### History: first run (2026-11-15), stopped before export

Kept as recorded on 2026-11-15, before C057 to C060 existed. Its "not evaluated" items are answered by the re-run above, and its candidate anchor table is the table the re-run used unchanged (now approved by the owner in chat).

Decision records: [`0040-c055-wave4-sync-result-fail.md`](../decisions/0040-c055-wave4-sync-result-fail.md) records this result (accepted 2026-11-18). [`0041-c056-wave4-sync-conflict-policy.md`](../decisions/0041-c056-wave4-sync-conflict-policy.md) (accepted 2026-11-15) approves the policy for the conflicts below (1B, 2A, 3A) and assigns the work to [C057](https://github.com/GHolmesDesigns/animation-studio/issues/120) and [C058](https://github.com/GHolmesDesigns/animation-studio/issues/121). It does not change this result.

The C052 transcript and C051 imports were prepared in the external evaluation folder. The C055 runner set the nearest spoken-word anchors on the first C048 project copy, then ran the paced fit scene by scene. It stopped at scene 003, before saving a revised project or exporting either cut. The revised-cut copy was never reached. The run recorded:

- **Scene 003 (the stop).** The nearest word for `02-head`, `04-torso`, `10-chair-desk` and `07-laptop` is the same word, `The` at frame 143. The paced fit returned one error, for the first pair it checked: `02-head` needs 1.01 s and 0.00 s is available before the `04-torso` anchor (`anchor.too-short`). It did not report on the other two objects at that frame.
- **Scene 004 (anchor refused, not a fit result).** The nearest word for `20-whiteboard` is `worked.` at frame 676. Setting that anchor was refused because the existing wipe would end at 9.84 s, past the first cut's 9.80 s scene window (`anchor.past-window`). The anchor was not saved. A paced fit before anchoring did not resolve this boundary.
- **Not evaluated.** The paced fit for scenes 004 and 005 never ran. Scene 004 ties `01-head`, `02-arm-mug` and `03-torso` to `So` at frame 418, and scene 005 ties seven objects to `The` at frame 754. It is not known whether the fit accepts those ties, so the conflicts above are the ones found before the stop, not a full count.
- **Scene 005, revised cut.** No anchor is dropped, because each selected word starts at or after frame 735.

**Rows outside the 15-frame gate.** `docs/pilot/sync-targets.md` sets the gate at 15 frames (0.5 s at 30 fps) between an object's start and its approved start. Twelve of the 24 gated rows have a nearest-word gap above 15 frames, so they cannot Pass against the approved start even if every anchor is met to the frame:

| Scene | Objects outside 15 frames | Nearest-word gaps (frames) |
| --- | --- | --- |
| 003 | `02-head`, `04-torso`, `10-chair-desk`, `07-laptop` | +39, +28, +26, +21 |
| 004 | `01-head` | +23 |
| 005 | `01-head`, `02-arms-mug`, `10-chair`, `03-torso`, `11-laptop`, `12-desk`, `13-desk-cards` | +34, +34, +32, +31, +28, +24, +22 |

The other twelve rows are within 15 frames. These are candidate gaps, not measured post-anchor starts. Decision 0041 (option B, approved) compares each object's actual start with its selected word start at the same 15-frame tolerance and reports drift from the approved start separately; C057 implements it. Until that lands, these twelve rows would read Fail against the approved start.

No re-exported cuts or C055 motion/object-start reports were produced. The Wave 3 and SSIM results in the “Wave 3 motion gates (C040)” and “Wave 3 motion result (C040)” sections above remain the C049/C040 evidence; they are not a C055 re-score. Report-hash determinism is unverified. The Wave 4 sync result is **Fail**. C055 re-runs after C057 and C058 land, under decision 0041. Within that re-run, do not change the 15-frame tolerance, move an anchor to a farther word, or change a reveal mode to clear this result; decision 0041 changes only what the tolerance is measured against.

External run evidence: `Documents/Animation Studio/pilot-eval-c055/stop-report.json` SHA-256 `C6C643554EAF19BE24A0C37C2FA944A83D617922EA40ED63F1EA6D890129C181`; `anchor-table.json` SHA-256 `917C73E30D5F5615C4941DC815BAEA860320907784ED125A50629F568B671086`; `words.json` SHA-256 `670BD6EB54CD6853097B6CEF268E4E75FA5143998F03E48642CC3B991F164D4F`. The C052 model SHA-256 is `A03779C86DF3323075F5E796CB2CE5029F00EC8869EEE3FDFB897AFE36C6D002`.

Candidate anchor table (non-speech `[MUSIC]` transcript markers are excluded; frame offsets are `word frame − approved start`; the owner must approve this table in the pull request). “First-cut anchor” is the result of setting the anchor on the first C048 copy; it does not mean the paced fit accepted it. “Revised-cut plan” is the card's rule for the revised cut, which was not run:

| Scene | Object | Nearest spoken word | Word frame | Approved start | Gap (frames) | First-cut anchor | Revised-cut plan |
| --- | --- | --- | ---: | ---: | ---: | --- | --- |
| 003 | `02-head` | The | 143 | 104 | +39 | Set | Anchor |
| 003 | `04-torso` | The | 143 | 115 | +28 | Set | Anchor |
| 003 | `10-chair-desk` | The | 143 | 117 | +26 | Set | Anchor |
| 003 | `07-laptop` | The | 143 | 122 | +21 | Set | Anchor |
| 003 | `05-arms-hands` | work | 161 | 160 | +1 | Set | Anchor |
| 003 | `20-shelf-plant-mug` | tools, | 191 | 200 | −9 | Set | Anchor |
| 004 | `01-head` | So | 418 | 395 | +23 | Set | Anchor |
| 004 | `02-arm-mug` | So | 418 | 408 | +10 | Set | Anchor |
| 004 | `03-torso` | So | 418 | 410 | +8 | Set | Anchor |
| 004 | `04-legs` | built | 438 | 432 | +6 | Set | Anchor |
| 004 | `10-chair-desk-laptop` | out. | 461 | 457 | +4 | Set | Anchor |
| 004 | `31-window-plant-stack` | planned, | 516 | 524 | −8 | Set | Anchor |
| 004 | `30-calendar-plant-files` | an | 589 | 589 | 0 | Set | Anchor |
| 004 | `20-whiteboard` | worked. | 676 | 673 | +3 | Refused (`anchor.past-window`) | Anchor |
| 005 | `01-head` | The | 754 | 720 | +34 | Set | Anchor |
| 005 | `02-arms-mug` | The | 754 | 720 | +34 | Set | Anchor |
| 005 | `10-chair` | The | 754 | 722 | +32 | Set | Anchor |
| 005 | `03-torso` | The | 754 | 723 | +31 | Set | Anchor |
| 005 | `11-laptop` | The | 754 | 726 | +28 | Set | Anchor |
| 005 | `12-desk` | The | 754 | 730 | +24 | Set | Anchor |
| 005 | `13-desk-cards` | The | 754 | 732 | +22 | Set | Anchor |
| 005 | `20-window-stacks` | problem | 772 | 766 | +6 | Set | Anchor |
| 005 | `30-calendar-plant-files` | could | 807 | 808 | −1 | Set | Anchor |
| 005 | `40-whiteboard` | and | 847 | 854 | −7 | Set | Anchor |

Non-gated objects (`003` `06-screen-windows` and `30-whiteboard`) receive no anchor and keep numbered draw order. The next step for the conflicts is decided in decision 0041: C057 scores starts against the word anchors, and C058 handles tied objects and the scene-window overrun. This card re-runs to exported cuts after both land.

## Wave 5 full Week 1 production (C070) — **Fail (2026-11-20)**

Card: [C070 - Produce the whole Week 1 video and record its result and time](https://github.com/GHolmesDesigns/animation-studio/issues/143). Decision record: [`0049-c070-week1-full-production-result.md`](../decisions/0049-c070-week1-full-production-result.md) (proposed). Inputs: [`week1-full-manifest.md`](week1-full-manifest.md) (C063). The tracing fix between runs 1 and 2 is C072 ([#154](https://github.com/GHolmesDesigns/animation-studio/issues/154), decision [0050](../decisions/0050-trace-a-layer-drawn-only-in-coloured-lines.md)).

**Result: Fail.** The whole Week 1 video was produced on the third run. Three of its seven scenes fail a graded Wave 3 row:
- **003:** median hand height 42.9%;
- **006:** 3 lift-less jumps, and median hand height 75.6%;
- **007:** median hand height 32.2%.

Everything else in the card's Pass condition passes:
- scenes 001, 002, 004 and 005 pass every graded row;
- every graded object start (17, in 003–005) is within 15 frames of its word, with 7 pen waits listed;
- final-frame SSIM is 0.9962 or more in every scene;
- all six whole-video checks pass;
- no cue was set by hand, and no approved-cut timing went in.

Nobody has watched the video. Every row is the report's.

### The three runs

All three ran `node scripts/produce.mjs <plan> --out <run folder>` from the repository, with `WHISPER_MODEL` set to `models/ggml-base.en.bin`. Folders are under `Documents/Animation Studio/pilot-eval-c070/week1-full/`.

| Run | Code (`main`) | Plan | Where it ended | Wall-clock (UTC) |
| --- | --- | --- | --- | --- |
| `run1/` | `6ee292a` | `production-plan.json` (v1) | **Stopped at `paths`, scene 007.** `20-circles` is three yellow outlines at luminance 202–221 against the tracer's ink limit of 128 (`input.no-line-art`) | 15:05:18–15:05:34 |
| `run2/` | `a20351c` (C072 merged) | v1, unchanged | **Stopped at `fit`, scene 001** (`duration.too-dense`). 25.17 s of drawing at the pace ceiling, against 8.71 s available: 65% of the 13.40 s window | 15:52:02–15:52:35 |
| `run3/` | `a20351c` | `production-plan-v2.json` (v2) | **Completed** (`"result": "ok"`) | 15:58:27–16:15:36 |

**Run 2, in detail.** It got through:
- every scene's path proposals, 007 included. `20-circles` was read by colour into 3 closed paths;
- transcription of the full narration, in 5.2 s. `words.json` came out byte-identical to C063's `week1-narration-words.json` (`774B74F9…`, 126 entries);
- the proposal, the cues and the objects.

Before asking the owner, a read-only probe (`probe/fit-density.mjs`) tried each scene's fit in memory on run 2's saved project. It saved nothing:

| Scene | Window | Drawing at the pace ceiling | Available (65% of the window) | Fit |
| --- | ---: | ---: | ---: | --- |
| 001 | 13.40 s | 25.17 s | 8.71 s | refused |
| 002 | 11.20 s | 20.29 s | 7.28 s | refused |
| 003 | 11.90 s | 8.07 s | 7.74 s | refused |
| 004 | 10.67 s | | | fits |
| 005 | 9.03 s | | | fits |
| 006 | 7.10 s | 17.81 s (`01-character-desk` alone 7.18 s) | 4.62 s | refused |
| 007 | 8.57 s | | | fits |

`probe/fit-with-reveals.mjs` then tried two sets of wipes, and with either one all seven scenes fit. The owner chose **option B**, which keeps 006's whiteboard drawn by the pen. Option A wiped all of 006. Plan v2 is v1 with those 10 wipes added and nothing else changed. Run 3's `proposal.json` is byte-identical to run 2's.

### What the plan sets

| Setting | Plan v1 (runs 1–2) | Plan v2 (run 3) |
| --- | --- | --- |
| Scene cues | Opening phrases for 001–006 from the manifest; `"phrase": null` for 007. No `cueTicks` or `cueWord` | Same |
| Object words | None (every anchor from decision 0047) | Same |
| Character flags | `01-character` (001, 002), `01-character-desk` (006), and the head, torso, arm and leg layers of 003–005 | Same |
| Reveals | 14 wipes on 003–005, carried over from the Wave 3 plans (decision 0031) | Those 14, plus 10 the owner chose after run 2: 001 `10-desk-laptop`, `11-papers-phone`, `20-calendar-shelf`; 002 `10-desk-front`, `20-whiteboard`, `30-calendar-plant-shelf`; 003 `30-whiteboard`; 006 `01-character-desk`, `30-window`, `31-calendar-plant-shelf-chair` |

All 24 reveals are wipes, left to right. None comes from the approved cut.

### Cues, path proposals and fits (run 3)

| Scene | Cue frame | Set by | Opening word | Regions resolved automatically | Fit window | Fit waits / pauses |
| --- | ---: | --- | --- | ---: | ---: | --- |
| 001 | 0 | rule: first scene | 1 "The" (142.8) | 133 | 402 frames | 1 / 1 |
| 002 | 402 | rule: 15 frames before the opening word | 17 "So" (417.6) | 98 | 336 | 0 / 0 |
| 003 | 738 | rule: 15 frames before | 41 "The" (753.6) | 49 | 357 | 3 / 0 |
| 004 | 1095 | rule: 15 frames before | 68 "So" (1110.0) | 123 | 320 | 3 / 0 |
| 005 | 1415 | rule: 15 frames before | 89 "On" (1430.4) | 165 | 271 | 2 / 0 |
| 006 | 1686 | rule: 15 frames before | 108 "A" (1701.6) | 94 | 213 | 0 / 0 |
| 007 | 1899 | rule: after the last spoken word (decision 0048) | none | 11 | 257 | 0 / 0 |

No cue is set by hand. 39 of the 42 objects are tied to their scene's opening word. 007's three objects are untied.

### Scene rows (run 3)

From `run3/report/motion-report.json`. **RO** marks a row that is report-only under decision 0045: the scene is tied to narration words, so the row cannot fail it. Every RO value here would also read Pass at its Wave 3 gate. 007 has no words of its own, so all its rows grade.

| Row (gate) | 001 | 002 | 003 | 004 | 005 | 006 | 007 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Drawing share (30–80%) | 34.8% RO | 43.8% RO | 61.9% RO | 42.8% RO | 41.0% RO | 32.4% RO | 62.3% Pass |
| Hold on the finished picture (≥ 2.0 s) | 4.10 RO | 5.90 RO | 4.13 RO | 5.73 RO | 4.93 RO | 4.40 RO | 3.20 Pass |
| Longest stall (≤ 1.5 s) | 0.27 RO | 0.20 RO | 0.20 RO | 0.27 RO | 0.20 RO | 0.17 RO | 0.13 Pass |
| Speed p50 (≤ 5,700 px/s) | 1,847 Pass | 2,454 Pass | 2,372 Pass | 1,722 Pass | 2,027 Pass | 3,813 Pass | 2,347 Pass |
| Speed p90 (≤ 12,600 px/s) | 4,286 Pass | 5,508 Pass | 5,480 Pass | 3,784 Pass | 4,001 Pass | 5,706 Pass | 5,693 Pass |
| Jumps > 150 px, lift < 2 frames (0) | 0 Pass | 0 Pass | 0 Pass | 0 Pass | 0 Pass | **3 Fail** | 0 Pass |
| Hand on screen (≥ 55%) | 99.3% RO | 98.6% RO | 97.3% RO | 98.6% RO | 99.1% RO | 97.1% RO | 92.5% Pass |
| Median hand height (45–65%) | 54.9% Pass | 51.7% Pass | **42.9% Fail** | 57.8% Pass | 55.6% Pass | **75.6% Fail** | **32.2% Fail** |
| Character first | Pass | Pass | Pass | Pass | Pass | Pass | N/A (no character) |
| Final-frame SSIM (≥ 0.95) | 0.9989 | 0.9987 | 0.9982 | 0.9975 | 0.9962 | 0.9979 | 0.9997 |
| **Scene result** | Pass | Pass | **Fail** | Pass | Pass | **Fail** | **Fail** |

What the report names for each hand-height Fail:
- **003:** `05-arms-hands` holds the hand low, at 22.2% for 83 frames. Its whiteboard, drawn by the pen in Waves 3 and 4, is wiped in plan v2.
- **006:** `20-whiteboard`, the only drawn layer, holds the hand high, at 76.4% for 65 frames.
- **007:** `30-title-words` holds the hand low, at 27.2% for 78 frames.

### Start rows (run 3, scenes 003–005)

Scored under decision 0045. **Gap** is the video start minus the word start, in frames. The sync targets in `sync-targets.md` cover scenes 003–005 only. In 001, 002 and 006 every object reads "no sync target" and none is graded.

| Scene | Object | Word (index) | Word frame | Video start | Gap | Row |
| --- | --- | --- | ---: | ---: | ---: | --- |
| 003 | `10-chair-desk` | The (41) | 753 | 754 | +1 | Pass |
| 003 | `07-laptop` | The (41) | 753 | 760 | +7 | Pass |
| 003 | `20-shelf-plant-mug` | The (41) | 753 | 767 | +14 | Pass |
| 003 | `02-head` | The (41) | 753 | 768 | +15 | Pass |
| 003 | `04-torso` | The (41) | 753 | 787 | +34 | Pen wait |
| 003 | `05-arms-hands` | The (41) | 753 | 824 | +71 | Pen wait |
| 003 | `06-screen-windows` | — | — | 906 | — | Not gated |
| 003 | `30-whiteboard` | — | — | — | — | Too small to measure |
| 004 | `30-calendar-plant-files` | So (68) | 1110 | 1111 | +1 | Pass |
| 004 | `01-head` | So (68) | 1110 | 1112 | +2 | Pass |
| 004 | `10-chair-desk-laptop` | So (68) | 1110 | 1112 | +2 | Pass |
| 004 | `20-whiteboard` | So (68) | 1110 | 1120 | +10 | Pass |
| 004 | `31-window-plant-stack` | So (68) | 1110 | 1122 | +12 | Pass |
| 004 | `02-arm-mug` | So (68) | 1110 | 1127 | +17 | Pen wait |
| 004 | `03-torso` | So (68) | 1110 | 1162 | +52 | Pen wait |
| 004 | `04-legs` | So (68) | 1110 | 1216 | +106 | Pen wait |
| 005 | `30-calendar-plant-files` | On (89) | 1430 | 1431 | +1 | Pass |
| 005 | `10-chair` | On (89) | 1430 | 1432 | +2 | Pass |
| 005 | `12-desk` | On (89) | 1430 | 1432 | +2 | Pass |
| 005 | `01-head` | On (89) | 1430 | 1433 | +3 | Pass |
| 005 | `13-desk-cards` | On (89) | 1430 | 1434 | +4 | Pass |
| 005 | `11-laptop` | On (89) | 1430 | 1437 | +7 | Pass |
| 005 | `40-whiteboard` | On (89) | 1430 | 1439 | +9 | Pass |
| 005 | `20-window-stacks` | On (89) | 1430 | 1441 | +11 | Pass |
| 005 | `02-arms-mug` | On (89) | 1430 | 1449 | +19 | Pen wait |
| 005 | `03-torso` | On (89) | 1430 | 1469 | +39 | Pen wait |

**Totals.** 17 graded rows, all Pass. 7 pen waits, none a miss.

**Pen waits.** Each lists the object it waited for:

| Object | Waited | For |
| --- | --- | --- |
| 003 `04-torso` | 1.13 s | `02-head` |
| 003 `05-arms-hands` | 2.37 s | `04-torso` |
| 004 `02-arm-mug` | 0.57 s | `01-head` |
| 004 `03-torso` | 1.73 s | `02-arm-mug` |
| 004 `04-legs` | 3.53 s | `03-torso` |
| 005 `02-arms-mug` | 0.63 s | `01-head` |
| 005 `03-torso` | 1.30 s | `02-arms-mug` |

**The report's "approved start" column** for these objects comes from the excerpt's sync targets, on the excerpt's timeline. It says nothing about Week 1, and it is not reproduced here.

### Whole video (run 3)

`motion-report.mjs --whole-video --reference`, run twice into `run3/report-whole-1/` and `report-whole-2/`. **Whole video: Pass.**

| Check | Result |
| --- | --- |
| The first scene starts at frame 0 | Pass |
| The video runs as long as the narration | Pass: 2,156 frames against the narration's 2,156; ffprobe reads 1920×1080, 30 fps, 71.866667 s |
| Every project scene is in the scene starts | Pass: 7 of 7 |
| Every scene in the starts is in the project | Pass: 7 of 7 |
| Every scene has its still | Pass |
| Every scene's final frame is at SSIM 0.95 or more | Pass |

### Approved-cut reference (read only, never a target)

The reference is the approved cut, `3BC8A06E…`. Its blank runs are 133–140, 403–415, 738–750, 1092–1105, 1413–1430 and 1682–1696. Segments 1–5 match stills 001–005, with margins of 0.355 to 0.751. Segments 0 (the title card) and 6 (006 fading into the end card) match no still, because the stills folder has no 000. So 006 and 007 have no reference start.

| Scene | Reference start | Production start | Difference (frames) |
| --- | ---: | ---: | ---: |
| 001 | 133 | 0 | −133. The produced video has no title card (decision 0047 starts 001 at 0) |
| 002 | 403 | 402 | −1 |
| 003 | 738 | 738 | 0 |
| 004 | 1092 | 1095 | +3 |
| 005 | 1413 | 1415 | +2 |
| 006 | — | 1686 | — |
| 007 | — | 1899 | — |

Baseline column: the same measures on the approved segment. They are not gates. Production values are in the scene rows above.

| Scene | Drawing share | Hold (s) | Stall (s) | Hand on screen | Hand height | Speed p50 / p90 |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 001 | 69.6% | 2.43 | 0.17 | 65.6% | 52.8% | 3,489 / 10,285 |
| 002 | 56.1% | 4.43 | 0.17 | 70.9% | 65.1% | 2,965 / 9,761 |
| 003 | 58.2% | 4.47 | 0.17 | 58.5% | 54.4% | 3,795 / 10,531 |
| 004 | 69.2% | 2.80 | 0.17 | 73.1% | 48.6% | 2,987 / 8,403 |
| 005 | 47.2% | 4.10 | 0.17 | 71.1% | 43.6% | 3,305 / 13,628 |

On these measures, the approved cut would read outside the hand-height gate in 002 (65.1%) and 005 (43.6%), and over the p90 speed cap in 005.

### Time (decision 0002)

From `run3/time-summary.md` (`log-time.mjs --summary`, from `run3/time-log.json` and `run3/run-log.json`):

| Category | Minutes | Entries | Source |
| --- | ---: | ---: | --- |
| Artwork preparation | 15 | 1 | Carried over from C063: the owner's Photoshop work, reported in chat |
| Cue timing | 0 | 0 | No cue or word was set by hand |
| Motion cleanup | 5 | 1 | Choosing the 10 wipes of plan v2 (option B) after run 2: the owner's estimate, given in chat |
| Revision | 0 | 0 | |
| **Total hands-on** | **20** | **2** | |

- **Render wait (16.85 minutes).** Transcription 0.08, the seven fits 0.33, freeze 0.03, export 10.67 and the report 5.74. The command's other steps took 0.29 minutes and are in neither total.
- **Outside the run log.** The two `--whole-video --reference` reports took 9.38 and 9.41 minutes (`run-stats.json`; peak memory about 1.2 GiB). They are not in the run log, so they are not in the render-wait total.
- **The stopped runs.** Run 1 has no render wait and 0.27 minutes of other steps. Run 2 has 0.27 minutes of render wait (transcription and the refused fit) and 0.28 minutes of other steps. Each folder has its own `time-summary.md`.
- **Not counted.** The owner's answers about the C072 fix and the option, and the C072 card's own work, are not counted here. C072 has its own pull request.

There is no pass threshold for time: decision 0002 has no earlier Week 1 production time to compare with.

### Report repeatability

The two `--whole-video --reference` passes are byte-identical in all five report files. Only `run-stats.json`, the wall-clock, differs. Without its `wholeVideo` and `reference` blocks, `motion-report.json` is identical to the produce command's own report in `run3/report/`. `contact-sheet.png`, `flagged-frames.png` and `flagged-frames.json` are byte-identical across all three.

### Evidence and hashes

Paths are under `Documents/Animation Studio/pilot-eval-c070/`. SHA-256.

| File | SHA-256 |
| --- | --- |
| `week1-full/production-plan.json` (v1, runs 1–2) | `5A9E83F43B1AAA0F1F27C11E0DBCF5139DE51C88387572F64A9869B384A840CE` |
| `week1-full/production-plan-v2.json` (run 3) | `2AF11AE0286534133EC33285724FCD394C443354DCC513EDCB878D3E7269EF4B` |
| `week1-full/run1/run-log.json` (`stopped`) | `014873EE4AF56D2E2AD4B54EC9C3230517FE2FBD16EAFC40A7D786FF25BC9EC6` |
| `week1-full/run1.log` | `FC0C8B40D86D31BFCB8D0AB51EA7C5B915E82DF2D0BF67DD824A71A4D118ADAA` |
| `week1-full/run2/run-log.json` (`stopped`) | `ADBFB42E687093732260E7B7AA07BCA20116125C07FA4FA0AB13ADC92849D1B6` |
| `week1-full/run2.log` | `D7B4C10ECE59B56D71660850DB142962D8F6861FA80727CCC6DBFDDB27133475` |
| `week1-full/run2/words.json` and `run3/words.json` (the same bytes as C063's words) | `774B74F91A7385C6BBC511A5F2C04718F303256067E4515ED43C710C9E23890B` |
| `week1-full/run2/proposal.json` and `run3/proposal.json` (the same bytes) | `E2A333E0CCF5102D8A4E1A5605FDD483C5F738BAA0C5475F8BDECB8D373445BC` |
| `week1-full/run3/run-log.json` (`ok`) | `7E76AE02EEFE3C0BB20BCD5CDD18F263069DFF5200C531D6A756A7E5CC11F514` |
| `week1-full/run3.log` | `7AADD60B932E14281DF8F9C66CEEDFC686379C9DC930310ABEA497800D649953` |
| `week1-full/run3/week1_full.mp4` | `EB43BCE6AD118A012A3098BB93F2F97FAE7CDDCE95A0EDD79B6FD2CFB250B0F9` |
| `week1-full/run3/project/project.json` | `D970DE373C61167D2616FAB67AC735709850A8A9C13B140AA11058B5ECEF9660` |
| `week1-full/run3/scenes.json` | `65910B8D0616D4150F117818F34D4F9BA4B8F430C979951797D4EF414AAAA7A9` |
| `week1-full/run3/report/motion-report.json` | `F01C2C2D8BFDC1A046597268AAA7C3D0E78400B0E5BED4FFA3F065EAA01DE6BC` |
| `week1-full/run3/report/motion-report.md` | `5033F982D6028FDC955C9F748A04B9AAB7338DA715CA4BCC6AEE61C743974FDD` |
| `week1-full/run3/report-whole-{1,2}/motion-report.json` | `3EF576A4A91EE4CDE9ECB9E05ACC2D867D3C1855DBE22BFA5DC6D5A532B67F56` |
| `week1-full/run3/report-whole-{1,2}/motion-report.md` (the one-page report the owner reads) | `C0DB925AF8A60DB7DFA1308C6FB5A9756FBBECD564CA8DC7514E87F6D77DFC8F` |
| `contact-sheet.png` (all three reports) | `6C99DA45A9627857FF078513C5C8F148C96C4055DEFE88ACEB17444C5D7F4748` |
| `flagged-frames.png` (all three) | `9820F34A6E2F9285797D03C7C701F2BDE7B0D4A5531EDB2476B3B3BA2087DA33` |
| `flagged-frames.json` (all three) | `D4F5381F957B5F2DF3B8925555533E3F870D6CE1FDDAF87B7ADC704C36F9F92E` |
| `week1-full/run3/time-log.json` (2 entries) | `7646964F71F1A122659805D4BFAB2CA054C6B7588D3D85363CEDE9C7A5F04228` |
| `week1-full/run3/time-summary.md` | `1733AB4F0B3AE7B874C9952499710FA3AE05FC61CF3F55A2262F467B1F7DC38B` |
| `probe/fit-density.mjs` / `.out` | `DA1FBD9D0ECD3D02EF55B76F4212BF25F3DC969A5CC9DFDEEC8DDD7D81AEF40F` / `BAF763002EF768B31C7A59094025FCF641BF543F898FA91E087D24336A87BEA3` |
| `probe/fit-with-reveals.mjs` / `.out` / `candidates.json` | `D1D8036ACE55DBC6A82BBEC8426E39182662DE05BD9B059123F781B2C6B76655` / `21ED81706F2703AF66AC15B0A16FF9A5A00C59582B42F53D8A90E3C502726835` / `D19D1138A59B5DE5D6FC8EA8EC3A95E79D5207AFF6A8FFA389591D7FA0C73076` |
| `probe/probe-007-layers.mjs` / `.out` (run 1) | `F409AADB63A2698C6765C33F1ACFD3F75A05B7BFE9A571D6C5BF20AEB0ED4ABD` / `1352F40E7E7DE812BBF2E6F279F55544EDAE8C840FB31CA85E7DEE7F0A54A258` |

The run logs' input hashes match the manifest: PSD `F8BB498A…`, narration `673074C2…`, hand `82224226…`.

### Card #143 acceptance criteria

| Criterion | Status |
| --- | --- |
| Plan, run log and proposal recorded with hashes; no cue set by hand; no approved-cut input but the report's reference | **Met.** Both plans, all three run logs and the proposal are above. All 21 cue entries across the three runs are phrase cues, with none set by hand, and the approved cut was read only by `--reference` |
| The cut covers every scene in the manifest; duration within one frame of the narration | **Met.** Scenes 001–007. 2,156 frames against 2,156 |
| Each scene's graded rows, sync rows, pen waits, report-only rows, final-frame SSIM and reference columns on the scorecard | **Met**, above |
| Time summary by category and in total, render wait apart, traced to `time-log.json` and `run-log.json` | **Met**, above |
| Decision record states Pass or Fail, names refusals and failing rows, leaves 0029, 0037 and 0046 unchanged | **Met.** Decision 0049: Fail. It names both refusals and the four failing rows in three scenes |
| No code, threshold, rule or art changes in this card | **Met.** The tracing fix is C072's own pull request, with decision 0050 |

### Not verified

- **How the video looks.** Nobody has watched it, and the result is the report's.
- **Export repeatability.** The export was made once, and the report was run twice on it.
- **The density probe** ran the fit in memory and saved nothing. Run 3 is the evidence that option B fits.
- **Scenes 001, 002 and 006 have no sync targets**, so their object starts are not graded.

## Wave 6 dense-scene fit choice (C073) — **B80 accepted (2026-11-20)**

C073 measured how to make room for Week 1 scenes whose line art needs more drawing time than the paced fit allows. Probe: `Documents/Animation Studio/pilot-eval-c073/probe/` on C070 run 2's project (`project.json` SHA-256 `21182b480dc2d759d27a32d2989f34a12c114ca28b3b35b59c4976ca9ccee217`). Decision [0051](../decisions/0051-dense-scene-fit-drawing-share.md).

### Choice

**B80:** raise `PACED_DRAWING_SHARE_MAX` from 0.65 to 0.80. Short-hop floor (C048) and chain distance stay. C073 changed no code. C078 ([#165](https://github.com/GHolmesDesigns/animation-studio/issues/165)) puts the 80% cap in force.

### Wipes still needed out of C070 option B's ten

| Option | Wipes left | 003 whiteboard wiped? | C067 / C065 cuts |
| --- | ---: | --- | --- |
| baseline | 10 | yes | identical |
| A | 7 | no | move 003–005 |
| B75 | 9 | no | identical |
| **B80** | **8** | **no** | **identical** |
| C12 / C16 | 10 | yes | move (C16: 003–005) |
| A+B80 (best wipe cut) | 6 | no | move 003–005 |

Full need / available / wipe-name tables for every option and combination are in decision 0051 and `pilot-eval-c073/probe/out/fit-options.md`.

### Probe hashes (outside the repository)

| File | SHA-256 |
| --- | --- |
| `probe/fit-options.mjs` | `9E1B3473048124FC42D4D12ADC12EFDF965E8F2119612533BF88E293571F0A1A` |
| `probe/override-hook.mjs` | `3F7F202896BCAF96D160FB5C09A68BC1A92957087189A17E3903F7AB6840E0E3` |
| `probe/register-override.mjs` | `C99A21213859AF481D21B863B010EE743E19A81EA579734012D6B4D5E4271984` |
| `probe/out/fit-options.json` | `7EB7871F7957441C295B1F975B309D907A6F68D0556D18041FD8FD26E3689E03` |
| `probe/out/fit-options.md` | `EECC71DE1DA4C7A09A0A9A51017A8DE3FDD5A6C25EA47008156EFC052E7A6C2A` |

## Wave 6 hand-height gate (C076) — **43–66% on a whole video (2026-11-20)**

C076 measured four ways to grade median hand height once the video is a whole Week 1 cut. The 45–65% row came from the approved excerpt. The approved full cut itself reads 52.8%, 65.1%, 54.4%, 48.6% and 43.6%, so two of those five miss it. Probe: `Documents/Animation Studio/pilot-eval-c076/probe/`, read only, on the C070 run 3 report, the reference column in `report-whole-1`, the C049 excerpt baseline and the C055 re-score. Decision [0053](../decisions/0053-whole-video-hand-height-band.md).

### Choice

**43–66% of the frame, on a `--whole-video` report.** That is the approved full cut's range, 43.6% to 65.1%, taken out to the next whole percent. A report that is not a whole video keeps 45–65%. C055 and C070 stay as scored. Week 1 scenes 003 (42.9%), 006 (75.6%) and 007 (32.2%) are still outside the new band. C076 changed no code and no threshold. C079 ([#166](https://github.com/GHolmesDesigns/animation-studio/issues/166)) puts the band in force.

The full table, the ink-height method and the other three options are in decision 0053 and `pilot-eval-c076/probe/out/hand-height-options.md`.

### Probe hashes (outside the repository)

| File | SHA-256 |
| --- | --- |
| `probe/hand-height-options.mjs` | `F9840F3CF23853AF80DA31A0F86734A05539CFF033FA42E1753CAF4FC6A85EE8` |
| `probe/out/hand-height-options.json` | `9B93CDD471C57C9D2AB04EF374A37502C1C056CAAF73D514D39C015978D24202` |
| `probe/out/hand-height-options.md` | `3EB5CBFF74533B417DBC10817D8BA9302F857E6905B25147E8E07409FCCACB2C` |

## Wave 6 Week 1 re-run (C077) — **Fail (2026-11-20)**

Card: [C077 - Produce the whole Week 1 video again and record its result and time](https://github.com/GHolmesDesigns/animation-studio/issues/160). Decision record: [`0054-c077-week1-rerun-result.md`](../decisions/0054-c077-week1-rerun-result.md) (proposed). It cites decision [0049](../decisions/0049-c070-week1-full-production-result.md) and does not change it. C070's rows above stay as scored.

**Result: Fail.** The video was produced on the second run, on `main` `7876d7e`, with the 80% drawing cap (C078), the fill-sweep lifts (C074), whole-video start rows (C075) and the 43–66% hand-height band (C079). Two scenes fail a graded row:

- **006:** median hand height 76.4%, and `20-whiteboard` starts 39 frames after its word;
- **007:** median hand height 32.2%.

Against C070 run 3, scene 003's hand height now passes (51.5%; the whiteboard is drawn) and scene 006's jump row now passes (0). Nobody has watched the video.

### The two runs

Both ran `node scripts/produce.mjs <plan> --out <run folder>` from the repository, with `WHISPER_MODEL` set to `models/ggml-base.en.bin`. Folders are under `Documents/Animation Studio/pilot-eval-c077/week1-rerun/`.

| Run | Plan | Where it ended | Wall-clock (UTC) |
| --- | --- | --- | --- |
| `run1/` | `production-plan.json` (v1, byte-identical to C070 plan v1) | **Stopped at `fit`, scene 001** (`duration.too-dense`). The message names 80% of the window, 10.72 s available | 00:42:51–00:43:22 |
| `run2/` | `production-plan-v2.json` | **Completed** (`"result": "ok"`) | 00:46:15–00:56:21 |

**The eight wipes.** A read-only probe (`probe-wipes.mjs`) tried every subset of C070 option B's ten on run 1's saved project. The fewest that fit:

| Scene | Wipes added | Fits with fewer? |
| --- | --- | --- |
| 001 | `10-desk-laptop`, `11-papers-phone`, `20-calendar-shelf` | no |
| 002 | `10-desk-front`, `20-whiteboard` | no. `30-calendar-plant-shelf` stays drawn |
| 003 | none | the Wave 3 wipes are enough. `30-whiteboard` stays drawn |
| 004, 005, 007 | none | yes |
| 006 | `01-character-desk`, `30-window`, `31-calendar-plant-shelf-chair` | no |

That is the set decision 0051 named. Plan v2 is v1 plus those eight, and nothing else. Run 2's `proposal.json` and `words.json` are byte-identical to C070 run 3's. `scenes.json` is byte-identical too: the cues did not move.

### What the plan sets

| Setting | Plan v1 (run 1) | Plan v2 (run 2) |
| --- | --- | --- |
| Scene cues | Opening phrases for 001–006; `"phrase": null` for 007. No `cueTicks` or `cueWord` | Same |
| Object words | None | Same |
| Character flags | The same layers as C070 plan v1 | Same. 006 `01-character-desk` stays a character and is also wiped |
| Reveals | The 14 Wave 3 wipes on 003–005 | Those 14, plus the eight above |

No reveal is taken from the approved cut. Both run logs' cue entries are phrase cues with `setByHand: false`.

### Cues (run 2)

| Scene | Cue frame | Set by | Opening word |
| --- | ---: | --- | --- |
| 001 | 0 | rule: first scene | 1 "The" (142.8) |
| 002 | 402 | rule: 15 frames before the opening word | 17 "So" (417.6) |
| 003 | 738 | rule: 15 frames before | 41 "The" (753.6) |
| 004 | 1095 | rule: 15 frames before | 68 "So" (1110.0) |
| 005 | 1415 | rule: 15 frames before | 89 "On" (1430.4) |
| 006 | 1686 | rule: 15 frames before | 108 "A" (1701.6) |
| 007 | 1899 | rule: after the last spoken word | none |

### Scene rows (run 2)

From `run2/report-whole-1/motion-report.json`, which is byte-identical to `report-whole-2`. **RO** is report-only under decision 0045. Hand height is graded at 43–66% because the report is `--whole-video` (decision 0053). The same heights in the produce command's own report, which is not a whole video, are graded at 45–65%. 003 passes both bands. 006 and 007 fail both.

| Row (gate) | 001 | 002 | 003 | 004 | 005 | 006 | 007 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Drawing share (30–80%) | 34.8% RO | 79.8% RO | 69.2% RO | 42.8% RO | 41.0% RO | 32.4% RO | 62.3% Pass |
| Hold on the finished picture (≥ 2.0 s) | 4.10 RO | 1.87 RO | 3.27 RO | 5.73 RO | 4.93 RO | 4.40 RO | 3.20 Pass |
| Longest stall (≤ 1.5 s) | 0.27 RO | 0.20 RO | 0.20 RO | 0.27 RO | 0.20 RO | 0.20 RO | 0.13 Pass |
| Speed p50 (≤ 5,700 px/s) | 1,847 Pass | 1,994 Pass | 2,638 Pass | 1,721 Pass | 2,027 Pass | 3,267 Pass | 2,347 Pass |
| Speed p90 (≤ 12,600 px/s) | 4,286 Pass | 4,873 Pass | 5,554 Pass | 3,784 Pass | 4,001 Pass | 5,607 Pass | 5,693 Pass |
| Jumps > 150 px, lift < 2 frames (0) | 0 Pass | 0 Pass | 0 Pass | 0 Pass | 0 Pass | 0 Pass | 0 Pass |
| Hand on screen (≥ 55%) | 99.3% RO | 99.3% RO | 97.6% RO | 98.6% RO | 99.1% RO | 97.1% RO | 92.5% Pass |
| Median hand height (43–66%) | 54.9% Pass | 62.5% Pass | 51.5% Pass | 57.8% Pass | 55.6% Pass | **76.4% Fail** | **32.2% Fail** |
| Character first | Pass | Pass | Pass | Pass | Pass | Pass | N/A |
| Final-frame SSIM (≥ 0.95) | 0.9989 | 0.9987 | 0.9982 | 0.9975 | 0.9962 | 0.9979 | 0.9997 |
| **Scene result** | Pass | Pass | Pass | Pass | Pass | **Fail** | **Fail** |

Scene 002's hold would read Fail at 2.0 s. The scene has word anchors, so the row cannot fail it. What the report names for the two hand-height Fails:

- **006:** `20-whiteboard` holds the hand high, at 77.2% for 65 frames.
- **007:** `30-title-words` holds the hand low, at 27.2% for 78 frames.

### Effect against C070 run 3

Same scene, this run minus run 3. A blank cell did not change at the printed precision. Hand height in run 3 was graded at 45–65%; here the whole-video band is 43–66%. A result change is named.

| Row | 001 | 002 | 003 | 004 | 005 | 006 | 007 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Drawing share | | 43.8% → 79.8% | 61.9% → 69.2% | | | | |
| Hold (s) | | 5.90 → 1.87, would fail, still RO | 4.13 → 3.27 | | | | |
| Longest stall (s) | | | | | | 0.17 → 0.20 | |
| Speed p50 | | 2,454 → 1,994 | 2,372 → 2,638 | 1,722 → 1,721 | | 3,813 → 3,267 | |
| Speed p90 | | 5,508 → 4,873 | 5,480 → 5,554 | | | 5,706 → 5,607 | |
| Jumps | | | | | | **3 Fail → 0 Pass** | |
| Hand on screen | | 98.6% → 99.3% | 97.3% → 97.6% | | | | |
| Median hand height | | 51.7% → 62.5%, still Pass | **42.9% Fail → 51.5% Pass** | | | 75.6% → 76.4%, still Fail | 32.2%, still Fail |
| Final-frame SSIM | | | | | | | |
| Scene result | Pass | Pass | **Fail → Pass** | Pass | Pass | Fail | Fail |

002 moved because `30-calendar-plant-shelf` is drawn instead of wiped. 003 moved because `30-whiteboard` is drawn. 006's jumps cleared under C074; the pen still spends the scene on the whiteboard, high in the frame.

### Start rows (run 2)

Scored under decisions 0045 and 0052, from the `--whole-video` report. **Gap** is the video start minus the word start, in frames. An object with no word is not in this table; 007's three objects read "not tied to a word". The approved-start columns are absent, as decision 0052 requires.

| Scene | Object | Word (index) | Word frame | Video start | Gap | Row |
| --- | --- | --- | ---: | ---: | ---: | --- |
| 001 | `20-calendar-shelf` | The (1) | 142 | 143 | +1 | Pass |
| 001 | `01-character` | The (1) | 142 | 144 | +2 | Pass |
| 001 | `11-papers-phone` | The (1) | 142 | 144 | +2 | Pass |
| 001 | `10-desk-laptop` | The (1) | 142 | 152 | +10 | Pass |
| 001 | `02-whiteboard` | The (1) | 142 | 273 | +131 | Pen wait |
| 002 | `10-desk-front` | So (17) | 417 | 418 | +1 | Pass |
| 002 | `01-character` | So (17) | 417 | 424 | +7 | Pass |
| 002 | `20-whiteboard` | So (17) | 417 | 426 | +9 | Pass |
| 002 | `30-calendar-plant-shelf` | So (17) | 417 | 568 | +151 | Pen wait |
| 003 | `10-chair-desk` | The (41) | 753 | 754 | +1 | Pass |
| 003 | `07-laptop` | The (41) | 753 | 760 | +7 | Pass |
| 003 | `20-shelf-plant-mug` | The (41) | 753 | 767 | +14 | Pass |
| 003 | `02-head` | The (41) | 753 | 768 | +15 | Pass |
| 003 | `04-torso` | The (41) | 753 | 787 | +34 | Pen wait |
| 003 | `05-arms-hands` | The (41) | 753 | 824 | +71 | Pen wait |
| 003 | `06-screen-windows` | The (41) | 753 | 906 | +153 | Pen wait |
| 003 | `30-whiteboard` | — | — | — | — | Too small to measure |
| 004 | `30-calendar-plant-files` | So (68) | 1110 | 1111 | +1 | Pass |
| 004 | `01-head` | So (68) | 1110 | 1112 | +2 | Pass |
| 004 | `10-chair-desk-laptop` | So (68) | 1110 | 1112 | +2 | Pass |
| 004 | `20-whiteboard` | So (68) | 1110 | 1120 | +10 | Pass |
| 004 | `31-window-plant-stack` | So (68) | 1110 | 1122 | +12 | Pass |
| 004 | `02-arm-mug` | So (68) | 1110 | 1127 | +17 | Pen wait |
| 004 | `03-torso` | So (68) | 1110 | 1162 | +52 | Pen wait |
| 004 | `04-legs` | So (68) | 1110 | 1216 | +106 | Pen wait |
| 005 | `30-calendar-plant-files` | On (89) | 1430 | 1431 | +1 | Pass |
| 005 | `10-chair` | On (89) | 1430 | 1432 | +2 | Pass |
| 005 | `12-desk` | On (89) | 1430 | 1432 | +2 | Pass |
| 005 | `01-head` | On (89) | 1430 | 1433 | +3 | Pass |
| 005 | `13-desk-cards` | On (89) | 1430 | 1434 | +4 | Pass |
| 005 | `11-laptop` | On (89) | 1430 | 1437 | +7 | Pass |
| 005 | `40-whiteboard` | On (89) | 1430 | 1439 | +9 | Pass |
| 005 | `20-window-stacks` | On (89) | 1430 | 1441 | +11 | Pass |
| 005 | `02-arms-mug` | On (89) | 1430 | 1449 | +19 | Pen wait |
| 005 | `03-torso` | On (89) | 1430 | 1469 | +39 | Pen wait |
| 006 | `31-calendar-plant-shelf-chair` | A (108) | 1701 | 1702 | +1 | Pass |
| 006 | `01-character-desk` | A (108) | 1701 | 1705 | +4 | Pass |
| 006 | `30-window` | A (108) | 1701 | 1715 | +14 | Pass |
| 006 | `20-whiteboard` | A (108) | 1701 | 1740 | +39 | **Fail** |

**Totals.** 28 graded rows: 27 Pass, 1 Fail. 10 pen waits. 007's three objects are not tied to a word. 003 `30-whiteboard` is too small to measure.

**Pen waits.** Each lists the object it waited for:

| Object | Waited | For |
| --- | --- | --- |
| 001 `02-whiteboard` | 4.37 s | `01-character` |
| 002 `30-calendar-plant-shelf` | 5.03 s | `01-character` |
| 003 `04-torso` | 1.13 s | `02-head` |
| 003 `05-arms-hands` | 2.37 s | `04-torso` |
| 003 `06-screen-windows` | 5.10 s | `05-arms-hands` |
| 004 `02-arm-mug` | 0.57 s | `01-head` |
| 004 `03-torso` | 1.73 s | `02-arm-mug` |
| 004 `04-legs` | 3.53 s | `03-torso` |
| 005 `02-arms-mug` | 0.63 s | `01-head` |
| 005 `03-torso` | 1.30 s | `02-arms-mug` |

**Against C070 run 3.** Scenes 004 and 005 are the same rows. Scene 003 adds `06-screen-windows` as a pen wait; C070 left it ungated because the excerpt table did not grade it. Scenes 001, 002 and 006 had no graded starts in C070. Their new rows are above. The one new miss is 006 `20-whiteboard`.

### Whole video (run 2)

`motion-report.mjs --whole-video --reference`, run twice into `run2/report-whole-1/` and `report-whole-2/`. **Whole video: Pass.**

| Check | Result |
| --- | --- |
| The first scene starts at frame 0 | Pass |
| The video runs as long as the narration | Pass: 2,156 frames against the narration's 2,156 |
| Every project scene is in the scene starts | Pass: 7 of 7 |
| Every scene in the starts is in the project | Pass: 7 of 7 |
| Every scene has its still | Pass |
| Every scene's final frame is at SSIM 0.95 or more | Pass |

### Approved-cut reference (read only)

The reference is the approved cut, `3BC8A06E…`. Segments 0 and 6 match no still, so 006 and 007 have no reference start. The baseline column is the same measures on the approved segment. It is not a gate, and it is unchanged from C070 because the approved cut did not change.

| Scene | Reference start | Production start | Difference (frames) |
| --- | ---: | ---: | ---: |
| 001 | 133 | 0 | −133 |
| 002 | 403 | 402 | −1 |
| 003 | 738 | 738 | 0 |
| 004 | 1092 | 1095 | +3 |
| 005 | 1413 | 1415 | +2 |
| 006 | — | 1686 | — |
| 007 | — | 1899 | — |

| Scene | Drawing share | Hold (s) | Stall (s) | Hand on screen | Hand height | Speed p50 / p90 |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 001 | 69.6% | 2.43 | 0.17 | 65.6% | 52.8% | 3,489 / 10,285 |
| 002 | 56.1% | 4.43 | 0.17 | 70.9% | 65.1% | 2,965 / 9,761 |
| 003 | 58.2% | 4.47 | 0.17 | 58.5% | 54.4% | 3,795 / 10,531 |
| 004 | 69.2% | 2.80 | 0.17 | 73.1% | 48.6% | 2,987 / 8,403 |
| 005 | 47.2% | 4.10 | 0.17 | 71.1% | 43.6% | 3,305 / 13,628 |

### Time

From `run2/time-summary.md`. Artwork preparation is 0. C070's 15 minutes are not carried over.

| Category | Minutes | Entries | Source |
| --- | ---: | ---: | --- |
| Artwork preparation | 0 | 0 | The artwork is unchanged |
| Cue timing | 0 | 0 | No cue or word was set by hand |
| Motion cleanup | 5 | 1 | Choosing the eight wipes after run 1, the fewest of option B that still fit |
| Revision | 0 | 0 | |
| **Total hands-on** | **5** | **1** | |

- **Render wait, run 2 (9.82 minutes).** Transcription 0.08, the seven fits 0.28, freeze 0.01, export 5.35, the report 4.09. Other steps are 0.29 minutes and are in neither total.
- **Outside the run log.** The two `--whole-video --reference` reports took 5.95 and 5.96 minutes (`run-stats.json`; peak memory about 1.4 GiB).
- **Run 1.** 0.23 minutes of render wait (transcription 0.09 and the refused fit 0.15) and 0.28 minutes of other steps. It has no hands-on entry.

### Report repeatability

The two `--whole-video --reference` passes are byte-identical in all five report files. Only `run-stats.json` differs (357,025 ms and 357,689 ms). `contact-sheet.png`, `flagged-frames.png` and `flagged-frames.json` are also byte-identical to the produce command's own report.

### Evidence and hashes

Paths are under `Documents/Animation Studio/pilot-eval-c077/week1-rerun/`. SHA-256.

| File | SHA-256 |
| --- | --- |
| `production-plan.json` (v1, run 1; same bytes as C070 plan v1) | `5A9E83F43B1AAA0F1F27C11E0DBCF5139DE51C88387572F64A9869B384A840CE` |
| `production-plan-v2.json` (run 2) | `AF7B3842839023BFE061B57F27B9310BB34A211FA0CC46929490A1796A73F706` |
| `run1/run-log.json` (`stopped`) | `781EC4F223B7965D0478640993D2A28CD272AC18F1D3361ABA47C356941A30A8` |
| `run1.log` | `0DBFB6D91D0B06ADC118D7E33046906D2C0F659525BB9ABB9DFFD83E3FCAA72A` |
| `run2/run-log.json` (`ok`) | `7186D2A9DFB21407DE247495E153DD500CF1A3916F11A90C8FDD9777425281F2` |
| `run2.log` | `10FE5DEA925AA9C7A5739B052B845149437C40B8BCC11585E9AA9EBAC75A79B8` |
| `run2/words.json` (same bytes as C063 and C070) | `774B74F91A7385C6BBC511A5F2C04718F303256067E4515ED43C710C9E23890B` |
| `run2/proposal.json` (same bytes as C070 runs 2 and 3) | `E2A333E0CCF5102D8A4E1A5605FDD483C5F738BAA0C5475F8BDECB8D373445BC` |
| `run2/week1_full.mp4` | `4F15DCA3A23D068EB24890B7AF7DFA8870827F5A2B2BBD37F55FA7A7A38AC7CF` |
| `run2/project/project.json` | `E02ADD6DFAC4E94D91BFCFE25B6A211FB31FFB40607CA0BA9F1439991815DF2D` |
| `run2/scenes.json` (same bytes as C070 run 3) | `65910B8D0616D4150F117818F34D4F9BA4B8F430C979951797D4EF414AAAA7A9` |
| `run2/report/motion-report.json` | `0695C966A26D0195EEA6E7BD48367B27D945B670647F7612F492E1AB50E308AC` |
| `run2/report/motion-report.md` | `EC1A0282E4E23176BDD449CAFB285B6582A533E1823376190D74A83A4E11E172` |
| `run2/report-whole-{1,2}/motion-report.json` | `F24483E75A56875C7D9993E2221B889E9FFDB94E7B5CF9AD5245B5913D21632E` |
| `run2/report-whole-{1,2}/motion-report.md` | `0DF3FD9134DAE2D127DFFD3A82A4979D2FAFD29EAC8343EF2BE9EAD3C08C1C13` |
| `contact-sheet.png` (all three reports) | `EA7408A335AB0546DB964543C41FE3C674B0E0EED0C4901276E73846B59EC248` |
| `flagged-frames.png` (all three) | `342E593363832AA80C9814E2646F174BAFB9AF7C7734920CE7577EBFBD182E01` |
| `flagged-frames.json` (all three) | `C2884DAEAEE376E75F1BDF1B2DF62FC986A055545222E470B09FE6CBC2FC3FEC` |
| `run2/time-log.json` (1 entry) | `8D725851396452DDC39DB9E837E783403DA0B434471B6A342CE6479C24AF45B8` |
| `run2/time-summary.md` | `397A5B328E79E0EF67D643D29BD68928BA2CF9B13900062EE764B341093F7C4E` |
| `probe-wipes.mjs` | `3F0D52AD43569879CE30456ED6920E0560B51E5671941493037221685DAC0151` |

The run logs' input hashes match the manifest: PSD `F8BB498A…`, narration `673074C2…`, hand `82224226…`.

### Card #160 acceptance criteria

| Criterion | Status |
| --- | --- |
| Plan, run log and proposal recorded with hashes; no cue set by hand; the only approved-cut input is the reference | **Met.** Both plans, both run logs and the proposal are above. All 14 cue entries are phrase cues. The approved cut was read only by `--reference` |
| The cut covers every scene, and its duration matches the narration within one frame | **Met.** Scenes 001–007. 2,156 frames against 2,156 |
| Every scene's graded rows, start rows, pen waits, report-only rows, final-frame SSIM and reference columns are on the scorecard, beside C070 run 3 | **Met**, above |
| Time summary by category and in total, render wait apart, traced to `time-log.json` and `run-log.json` | **Met**, above |
| Decision record states Pass or Fail, and names any refusal or failing row | **Met.** Decision 0054: Fail. It names run 1's refusal and the failing rows in 006 and 007 |
| No code, threshold, rule or art changes in this card | **Met.** The cap, the lifts and the hand-height band are C078, C074 and C079 |

### Not verified

- **How the video looks.** Nobody has watched it.
- **Export repeatability.** The export was made once, and the report was run twice on it.

## Wave 7 clear 006/007 rows (C080) — **006 D + 007 B (2026-11-21)**

C080 measured how scenes 006 and 007 clear the graded rows that failed in C077. Probe: `Documents/Animation Studio/pilot-eval-c080/probe/`, read only, on C077 run 2's project (`project.json` SHA-256 `E02ADD6DFAC4E94D91BFCFE25B6A211FB31FFB40607CA0BA9F1439991815DF2D`). Decision [0055](../decisions/0055-c080-clear-006-007-rows.md). Cites decisions [0053](../decisions/0053-whole-video-hand-height-band.md) and [0054](../decisions/0054-c077-week1-rerun-result.md). It does not change 0049 or 0054.

### Choice

**006 D** (wipe every layer) and **007 B** (wipe `30-title-words`, keep the other two drawn). Both are plan-only reveal changes. 006 B and 006 C refuse the 80% fit (the character alone needs 7.18 s against 5.68 s). 007 C matches B's hand height; wipe is preferred over pop. 007 D stays Fail at 41.5%.

| Option | Hand height | Band | Fit at 80% | Starts / waits |
| --- | ---: | --- | --- | --- |
| 006 A | 76.5% | Fail | fits | whiteboard Fail late by 39 |
| 006 B | — | — | refuse | — |
| 006 C | — | — | refuse | — |
| **006 D** | n/a | na | fits | all four Pass |
| 007 A | 32.4% | Fail | fits | three not-tied |
| **007 B** | 59.5% | Pass | fits | three not-tied |
| 007 C | 59.5% | Pass | fits | three not-tied |
| 007 D | 41.5% | Fail | fits | three not-tied |

C067 phrases and C065 regression plans stay byte-identical under every option. Full per-object tables are in decision 0055 and `pilot-eval-c080/probe/out/clear-006-007-options.md`. Two probe runs were byte-identical.

### Probe hashes (outside the repository)

| File | SHA-256 |
| --- | --- |
| `probe/clear-006-007-options.mjs` | `75AED812E12CCF8383812A634D7869BA345E0B3471674202ECF2BD9708FFA75F` |
| `probe/out/clear-006-007-options.json` | `7916C95AE439042F54AAD9DEEB42FFCD1EDA9FE8C9FDEBF2814FA0D39675C082` |
| `probe/out/clear-006-007-options.md` | `6E467337FBE5719DD83DA57E482BA1D11C1C67E2FC3D6476D7C1D06D64A0C419` |

## Wave 7 Week 1 re-run (C081) — **Pass (2026-11-21)**

Card: [C081 - Produce the whole Week 1 video again and record its result and time](https://github.com/GHolmesDesigns/animation-studio/issues/171). Decision record: [`0056-c081-week1-clear-rerun-result.md`](../decisions/0056-c081-week1-clear-rerun-result.md) (accepted). It cites decisions [0054](../decisions/0054-c077-week1-rerun-result.md) and [0055](../decisions/0055-c080-clear-006-007-rows.md) and does not change them. C070's and C077's rows above stay as scored.

**Result: Pass.** The video was produced on the first run, on `main` `b519b51`, with C077's gates and the two plan-only reveal changes decision 0055 chose (006 D and 007 B). Every scene passes every graded row. Against C077 run 2, scenes 001–005 are unchanged at the printed precision; 006 and 007 move from Fail to Pass. The owner later watched the cut (below); that review is not a Pass gate.

### The run

Ran `node scripts/produce.mjs <plan> --out <run folder>` from the repository, with `WHISPER_MODEL` set to the studio `models/ggml-base.en.bin`. Folders are under `Documents/Animation Studio/pilot-eval-c081/week1-rerun/`.

| Run | Plan | Where it ended | Wall-clock (UTC) |
| --- | --- | --- | --- |
| `run1/` | `production-plan-v3.json` | **Completed** (`"result": "ok"`) | 17:23:06–17:33:15 |

**Plan v3.** C077 plan v2 (`af7b3842…`), plus:

| Scene | Change (decision 0055) |
| --- | --- |
| 006 | Wipe every layer (`01-character-desk`, `20-whiteboard`, `30-window`, `31-calendar-plant-shelf-chair`), left to right |
| 007 | Wipe `30-title-words` left to right; keep `10-whiteboard-chair` and `20-circles` drawn |

Nothing else. Run 1's `proposal.json`, `words.json` and `scenes.json` are byte-identical to C077 run 2's. The cues did not move.

### What the plan sets

| Setting | Plan v3 (run 1) |
| --- | --- |
| Scene cues | Opening phrases for 001–006; `"phrase": null` for 007. No `cueTicks` or `cueWord` |
| Object words | None |
| Character flags | The same layers as C077 plan v2 |
| Reveals | C077 v2's 14 Wave 3 wipes plus eight density wipes, plus 006's `20-whiteboard` wipe and 007's `30-title-words` wipe |

No reveal is taken from the approved cut. The run log's cue entries are phrase cues with `setByHand: false`.

### Cues (run 1)

| Scene | Cue frame | Set by | Opening word |
| --- | ---: | --- | --- |
| 001 | 0 | rule: first scene | 1 "The" (142.8) |
| 002 | 402 | rule: 15 frames before the opening word | 17 "So" (417.6) |
| 003 | 738 | rule: 15 frames before | 41 "The" (753.6) |
| 004 | 1095 | rule: 15 frames before | 68 "So" (1110.0) |
| 005 | 1415 | rule: 15 frames before | 89 "On" (1430.4) |
| 006 | 1686 | rule: 15 frames before | 108 "A" (1701.6) |
| 007 | 1899 | rule: after the last spoken word | none |

### Scene rows (run 1)

From `run1/report-whole-1/motion-report.json`, which is byte-identical to `report-whole-2`. **RO** is report-only under decision 0045. Hand height is graded at 43–66% because the report is `--whole-video` (decision 0053).

| Row (gate) | 001 | 002 | 003 | 004 | 005 | 006 | 007 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Drawing share (30–80%) | 34.8% RO | 79.8% RO | 69.2% RO | 42.8% RO | 41.0% RO | 6.6% RO | 37.0% Pass |
| Hold on the finished picture (≥ 2.0 s) | 4.10 RO | 1.87 RO | 3.27 RO | 5.73 RO | 4.93 RO | 6.07 RO | 5.37 Pass |
| Longest stall (≤ 1.5 s) | 0.27 RO | 0.20 RO | 0.20 RO | 0.27 RO | 0.20 RO | 0.00 RO | 0.10 Pass |
| Speed p50 (≤ 5,700 px/s) | 1,847 Pass | 1,994 Pass | 2,638 Pass | 1,721 Pass | 2,027 Pass | n/a | 4,627 Pass |
| Speed p90 (≤ 12,600 px/s) | 4,286 Pass | 4,873 Pass | 5,554 Pass | 3,784 Pass | 4,001 Pass | n/a | 5,705 Pass |
| Jumps > 150 px, lift < 2 frames (0) | 0 Pass | 0 Pass | 0 Pass | 0 Pass | 0 Pass | 0 Pass | 0 Pass |
| Hand on screen (≥ 55%) | 99.3% RO | 99.3% RO | 97.6% RO | 98.6% RO | 99.1% RO | 0.0% RO | 75.0% Pass |
| Median hand height (43–66%) | 54.9% Pass | 62.5% Pass | 51.5% Pass | 57.8% Pass | 55.6% Pass | n/a | 59.2% Pass |
| Character first | Pass | Pass | Pass | Pass | Pass | Pass | N/A |
| Final-frame SSIM (≥ 0.95) | 0.9989 | 0.9987 | 0.9982 | 0.9975 | 0.9962 | 0.9979 | 0.9997 |
| **Scene result** | Pass | Pass | Pass | Pass | Pass | **Pass** | **Pass** |

Scene 002's hold would read Fail at 2.0 s. The scene has word anchors, so the row cannot fail it. Scene 006's hand-height and speed rows are `na` because the pen draws nothing; that is not a Fail (decision 0055).

### Effect against C077 run 2

Same scene, this run minus C077 run 2. A blank cell did not change at the printed precision. A result change is named.

| Row | 001 | 002 | 003 | 004 | 005 | 006 | 007 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Drawing share | | | | | | 32.4% → 6.6% | 62.3% → 37.0% |
| Hold (s) | | | | | | 4.40 → 6.07 | 3.20 → 5.37 |
| Longest stall (s) | | | | | | 0.20 → 0.00 | 0.13 → 0.10 |
| Speed p50 | | | | | | 3,267 Pass → n/a | 2,347 → 4,627 |
| Speed p90 | | | | | | 5,607 Pass → n/a | 5,693 → 5,705 |
| Hand on screen | | | | | | 97.1% → 0.0% | 92.5% → 75.0% |
| Median hand height | | | | | | **76.4% Fail → n/a** | **32.2% Fail → 59.2% Pass** |
| Scene result | Pass | Pass | Pass | Pass | Pass | **Fail → Pass** | **Fail → Pass** |

006 moves because every layer is wiped (006 D). 007 moves because `30-title-words` is wiped (007 B); the pen draws the chair and circles instead.

### Start rows (run 1)

Scored under decisions 0045 and 0052, from the `--whole-video` report. **Gap** is the video start minus the word start, in frames. An object with no word is not in this table; 007's three objects read "not tied to a word". The approved-start columns are absent, as decision 0052 requires.

| Scene | Object | Word (index) | Word frame | Video start | Gap | Row |
| --- | --- | --- | ---: | ---: | ---: | --- |
| 001 | `20-calendar-shelf` | The (1) | 142 | 143 | +1 | Pass |
| 001 | `01-character` | The (1) | 142 | 144 | +2 | Pass |
| 001 | `11-papers-phone` | The (1) | 142 | 144 | +2 | Pass |
| 001 | `10-desk-laptop` | The (1) | 142 | 152 | +10 | Pass |
| 001 | `02-whiteboard` | The (1) | 142 | 273 | +131 | Pen wait |
| 002 | `10-desk-front` | So (17) | 417 | 418 | +1 | Pass |
| 002 | `01-character` | So (17) | 417 | 424 | +7 | Pass |
| 002 | `20-whiteboard` | So (17) | 417 | 426 | +9 | Pass |
| 002 | `30-calendar-plant-shelf` | So (17) | 417 | 568 | +151 | Pen wait |
| 003 | `10-chair-desk` | The (41) | 753 | 754 | +1 | Pass |
| 003 | `07-laptop` | The (41) | 753 | 760 | +7 | Pass |
| 003 | `20-shelf-plant-mug` | The (41) | 753 | 767 | +14 | Pass |
| 003 | `02-head` | The (41) | 753 | 768 | +15 | Pass |
| 003 | `04-torso` | The (41) | 753 | 787 | +34 | Pen wait |
| 003 | `05-arms-hands` | The (41) | 753 | 824 | +71 | Pen wait |
| 003 | `06-screen-windows` | The (41) | 753 | 906 | +153 | Pen wait |
| 003 | `30-whiteboard` | — | — | — | — | Too small to measure |
| 004 | `30-calendar-plant-files` | So (68) | 1110 | 1111 | +1 | Pass |
| 004 | `01-head` | So (68) | 1110 | 1112 | +2 | Pass |
| 004 | `10-chair-desk-laptop` | So (68) | 1110 | 1112 | +2 | Pass |
| 004 | `20-whiteboard` | So (68) | 1110 | 1120 | +10 | Pass |
| 004 | `31-window-plant-stack` | So (68) | 1110 | 1122 | +12 | Pass |
| 004 | `02-arm-mug` | So (68) | 1110 | 1127 | +17 | Pen wait |
| 004 | `03-torso` | So (68) | 1110 | 1162 | +52 | Pen wait |
| 004 | `04-legs` | So (68) | 1110 | 1216 | +106 | Pen wait |
| 005 | `30-calendar-plant-files` | On (89) | 1430 | 1431 | +1 | Pass |
| 005 | `10-chair` | On (89) | 1430 | 1432 | +2 | Pass |
| 005 | `12-desk` | On (89) | 1430 | 1432 | +2 | Pass |
| 005 | `01-head` | On (89) | 1430 | 1433 | +3 | Pass |
| 005 | `13-desk-cards` | On (89) | 1430 | 1434 | +4 | Pass |
| 005 | `11-laptop` | On (89) | 1430 | 1437 | +7 | Pass |
| 005 | `40-whiteboard` | On (89) | 1430 | 1439 | +9 | Pass |
| 005 | `20-window-stacks` | On (89) | 1430 | 1441 | +11 | Pass |
| 005 | `02-arms-mug` | On (89) | 1430 | 1449 | +19 | Pen wait |
| 005 | `03-torso` | On (89) | 1430 | 1469 | +39 | Pen wait |
| 006 | `31-calendar-plant-shelf-chair` | A (108) | 1701 | 1702 | +1 | Pass |
| 006 | `01-character-desk` | A (108) | 1701 | 1705 | +4 | Pass |
| 006 | `20-whiteboard` | A (108) | 1701 | 1710 | +9 | **Pass** |
| 006 | `30-window` | A (108) | 1701 | 1715 | +14 | Pass |

**Totals.** 28 graded rows: 28 Pass, 0 Fail. 10 pen waits. 007's three objects are not tied to a word. 003 `30-whiteboard` is too small to measure.

**Pen waits.** Each lists the object it waited for:

| Object | Waited | For |
| --- | --- | --- |
| 001 `02-whiteboard` | 4.37 s | `01-character` |
| 002 `30-calendar-plant-shelf` | 5.03 s | `01-character` |
| 003 `04-torso` | 1.13 s | `02-head` |
| 003 `05-arms-hands` | 2.37 s | `04-torso` |
| 003 `06-screen-windows` | 5.10 s | `05-arms-hands` |
| 004 `02-arm-mug` | 0.57 s | `01-head` |
| 004 `03-torso` | 1.73 s | `02-arm-mug` |
| 004 `04-legs` | 3.53 s | `03-torso` |
| 005 `02-arms-mug` | 0.63 s | `01-head` |
| 005 `03-torso` | 1.30 s | `02-arms-mug` |

**Against C077 run 2.** Scenes 001–005 are the same rows. Scene 006's four starts all Pass; C077's `20-whiteboard` Fail (+39) is gone (now +9). No new miss.

### Whole video (run 1)

`motion-report.mjs --whole-video --reference`, run twice into `run1/report-whole-1/` and `report-whole-2/`. **Whole video: Pass.**

| Check | Result |
| --- | --- |
| The first scene starts at frame 0 | Pass |
| The video runs as long as the narration | Pass: 2,156 frames against the narration's 2,156 |
| Every project scene is in the scene starts | Pass: 7 of 7 |
| Every scene in the starts is in the project | Pass: 7 of 7 |
| Every scene has its still | Pass |
| Every scene's final frame is at SSIM 0.95 or more | Pass |

### Approved-cut reference (read only)

The reference is the approved cut, `3BC8A06E…`. Segments 0 and 6 match no still, so 006 and 007 have no reference start. The baseline column is the same measures on the approved segment. It is not a gate, and it is unchanged from C077 because the approved cut did not change.

| Scene | Reference start | Production start | Difference (frames) |
| --- | ---: | ---: | ---: |
| 001 | 133 | 0 | −133 |
| 002 | 403 | 402 | −1 |
| 003 | 738 | 738 | 0 |
| 004 | 1092 | 1095 | +3 |
| 005 | 1413 | 1415 | +2 |
| 006 | — | 1686 | — |
| 007 | — | 1899 | — |

| Scene | Drawing share | Hold (s) | Stall (s) | Hand on screen | Hand height | Speed p50 / p90 |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 001 | 69.6% | 2.43 | 0.17 | 65.6% | 52.8% | 3,489 / 10,285 |
| 002 | 56.1% | 4.43 | 0.17 | 70.9% | 65.1% | 2,965 / 9,761 |
| 003 | 58.2% | 4.47 | 0.17 | 58.5% | 54.4% | 3,795 / 10,531 |
| 004 | 69.2% | 2.80 | 0.17 | 73.1% | 48.6% | 2,987 / 8,403 |
| 005 | 47.2% | 4.10 | 0.17 | 71.1% | 43.6% | 3,305 / 13,628 |

### Time

From `run1/time-summary.md`. Artwork preparation is 0. C070's and C077's minutes are not carried over.

| Category | Minutes | Entries | Source |
| --- | ---: | ---: | --- |
| Artwork preparation | 0 | 0 | The artwork is unchanged |
| Cue timing | 0 | 0 | No cue or word was set by hand |
| Motion cleanup | 2 | 1 | Applying C080's 006 D and 007 B reveals to plan v3 |
| Revision | 0 | 0 | |
| **Total hands-on** | **2** | **1** | |

- **Render wait, run 1 (9.87 minutes).** Transcription 0.09, the seven fits 0.27, freeze 0.01, export 5.34, the report 4.17. Other steps are 0.28 minutes and are in neither total.
- **Outside the run log.** The two `--whole-video --reference` reports took 6.06 and 5.93 minutes (`run-stats.json`; peak memory about 1.4–1.5 GiB).

### Report repeatability

The two `--whole-video --reference` passes are byte-identical in all five report files. Only `run-stats.json` differs (363,581 ms and 355,925 ms).

### Evidence and hashes

Paths are under `Documents/Animation Studio/pilot-eval-c081/week1-rerun/`. SHA-256.

| File | SHA-256 |
| --- | --- |
| `production-plan-v3.json` | `6055C408CA1BD5666FD3D7E2A00120904D97B8C1378C31711542D2EFA337AE7E` |
| `run1/run-log.json` (`ok`) | `7578D9A14F7F5040E1A63F448871E7E7DBA5812784AF77F976A3117327D62AD9` |
| `run1.log` | `4E8DD1B85BCCC98E6CC65A00BEAE2664E76DBC7451E3B2579A65EA3380F535EA` |
| `run1/words.json` (same bytes as C063, C070 and C077) | `774B74F91A7385C6BBC511A5F2C04718F303256067E4515ED43C710C9E23890B` |
| `run1/proposal.json` (same bytes as C070 runs 2–3 and C077 run 2) | `E2A333E0CCF5102D8A4E1A5605FDD483C5F738BAA0C5475F8BDECB8D373445BC` |
| `run1/week1_full.mp4` | `7B73F362C110A9E7640FDB28BBC4F6DB52A3524A22B1EB6CA0996BB75CE17717` |
| `run1/project/project.json` | `D4773F301FC590A4E5AD41A3AD9EEA48AA5DADF6057A10ED5F1C69F63DF7AB03` |
| `run1/scenes.json` (same bytes as C070 run 3 and C077 run 2) | `65910B8D0616D4150F117818F34D4F9BA4B8F430C979951797D4EF414AAAA7A9` |
| `run1/report/motion-report.json` | `7756442057A992F3608F9CF8EA48758FBEF3EFF1D92772304ECA19EEDDB2F9FE` |
| `run1/report/motion-report.md` | `5B3C1C84B34A3444F293809270642988E583D213BD27C271163F831F852E73C6` |
| `run1/report-whole-{1,2}/motion-report.json` | `3CADFDE4BFCCA900BE8FF5379BF534DF14CF0E776DADBE770B13B96893579C9E` |
| `run1/report-whole-{1,2}/motion-report.md` | `851B6C0C82176F7EEA5D96FA9E2997C682EF03BC7700C225C96339A6672B5F74` |
| `contact-sheet.png` (both whole-video reports) | `77E950C179E255A24442332DF60C9C0F8A6A0856F4DE671FD01DA1726B6951BA` |
| `flagged-frames.png` (both) | `8592CD7561DA907DBE871D252CEA74D0691550F6F74B68024009827320B5A52E` |
| `flagged-frames.json` (both) | `F448D02DD2B51B2F02448DCCAF7F1927E803F7AD558E652D9DF01F417D853C22` |
| `run1/time-log.json` (1 entry) | `832AE337D604151795082EB826E25784655CB6BD7D4F155CB5CDA92D2DD53E81` |
| `run1/time-summary.md` | `A277D05B388E8BE46DEA5156BD3A7C2120B21CE1B69D00564A85CAC2D3A2B821` |

The run log's input hashes match the manifest: PSD `F8BB498A…`, narration `673074C2…`, hand `82224226…`.

### Card #171 acceptance criteria

| Criterion | Status |
| --- | --- |
| Plan, run log and proposal recorded with hashes; no cue set by hand; the only approved-cut input is the reference | **Met.** Plan v3, the run log and the proposal are above. All 7 cue entries are phrase cues. The approved cut was read only by `--reference` |
| The cut covers every scene, and its duration matches the narration within one frame | **Met.** Scenes 001–007. 2,156 frames against 2,156 |
| Every scene's graded rows, start rows, pen waits, report-only rows, final-frame SSIM and reference columns are on the scorecard, beside C077 run 2, with each row's effect named | **Met**, above |
| Time summary by category and in total, render wait apart, traced to `time-log.json` and `run-log.json` | **Met**, above |
| Decision record states Pass or Fail, and names any refusal or failing row; decisions 0049 and 0054 unchanged | **Met.** Decision 0056: Pass. No refusal. No failing row. 0049 and 0054 unchanged |
| No code, threshold, rule or art changes in this card | **Met.** Plan-only reveal changes from decision 0055 |

### Owner review

Reviewer: Garnie Holmes. Date: 2026-11-21. File watched: `pilot-eval-c081/week1-rerun/run1/week1_full.mp4`, SHA-256 `7B73F362C110A9E7640FDB28BBC4F6DB52A3524A22B1EB6CA0996BB75CE17717` (recomputed on this card; matches the evidence table above).

Verdict, word for word: **Looks good.**

Scene 006 has no pen strokes (every layer wiped, decision 0055). The owner accepts how that looks.

This review is not a gate and does not change C081's Pass, any row, or its time. Decision 0056 addendum (C082).

### Not verified

- **Export repeatability.** The export was made once, and the report was run twice on it.

## Wave 8 dense-scene lift choice (C083) — **none accepted (2026-11-21)**

C083 measured path-order and lift options so a dense scene could keep more layers on the pen than C081's 16. Probe: `Documents/Animation Studio/pilot-eval-c083/probe/` on C070 run 2's project (`project.json` SHA-256 `21182b480dc2d759d27a32d2989f34a12c114ca28b3b35b59c4976ca9ccee217`) and plan v3's 22 density wipes. Decision [0057](../decisions/0057-dense-scene-lift-options.md). Decision 0056 is unchanged.

### Choice

**None.** Keep today's path order, C048's 1-frame short-hop floor, and the 5,700 px/s ceiling. Do not take P1, P2, A, or S. Under those rules only **eight** of plan v3's 22 density wipes are required for fit (the B80 set from decision 0051), so the pen can draw 32 layers before any lift-rule change. C083 changed no code. There is no build card from this choice; decision 0051 §2 stays open if a later run still needs more on the pen.

### Density wipes and regression

| Option | Density wipes | Pen layers | C067 / C065 | Fewest-wipe grade Fails (named) |
| --- | ---: | ---: | --- | --- |
| **baseline** | **8** | **32** | **identical** | 002 character start late |
| P1 / P2 / A | 6 | 34 | move 003–005 | hand height and/or start rows |
| S and every +S | 6–3 | 34–37 | move 003–005 | speed p50 on 007, plus hand height |
| P2+A+S (best wipe cut) | 3 | 37 | move 003–005 | 001/006 hand height; 007 speed p50 |

Full need / wipe-name / grade tables are in decision 0057 and `pilot-eval-c083/probe/out/lift-options.md`. The wipe and regression tables from two probe runs match.

### Probe hashes (outside the repository)

| File | SHA-256 |
| --- | --- |
| `probe/lift-options.mjs` | `2BD46E72B11CB30E80A25B0D3EB4E4EE61EEABB991E6D7AFA28467A2928BC629` |
| `probe/reorder.mjs` | `FFC489E12E556CADE000EE350AEAAD49099E47B8E65E691769ABE910BD31B3D4` |
| `probe/override-hook.mjs` | `4DDE97DC8501524951BED41B7F95BF579320EB006B0598323DFE7B63C549BA9B` |
| `probe/register-override.mjs` | `C99A21213859AF481D21B863B010EE743E19A81EA579734012D6B4D5E4271984` |
| `probe/out/lift-options.json` | `229C8DE432970749323BFC9FED889A5CC102B78466BE4086B0FFDC47C0E10011` |
| `probe/out/lift-options.md` | `8B19BC9310A2D1C86E0F8BE7103E2476ECE8030476DBAB923D150D9013826E21` |

## Wave 8 Week 1 fewest-wipes run (C085) — **Fail (2026-11-22)**

Card: [C085 - Produce Week 1 again with the fewest wipes and record its result and time](https://github.com/GHolmesDesigns/animation-studio/issues/177). Decision record: [`0059-c085-week1-fewest-wipes-result.md`](../decisions/0059-c085-week1-fewest-wipes-result.md) (proposed). It cites decisions [0056](../decisions/0056-c081-week1-clear-rerun-result.md), [0057](../decisions/0057-dense-scene-lift-options.md) and [0058](../decisions/0058-propose-fewest-density-wipes.md) and does not change 0049, 0054 or 0056. C070's, C077's and C081's rows above stay as scored.

**Result: Fail.** The video was produced on `main` `8e8d4b1`. Plan v4 keeps C081 plan v3's phrases, `"phrase": null` for 007, and the character flags, and it keeps one reveal: 007's `30-title-words` wipe. The other 23 wipes are dropped, so decision 0058 proposes the density wipes. Scene 006's layers are left to the rule. Run 1 completed. Scenes 003 and 006 fail median hand height. Every other graded row passes. No plan reveal was changed after those rows.

### The run

Ran `node scripts/produce.mjs <plan> --out <run folder>` from the repository, with `WHISPER_MODEL` set to the studio `models/ggml-base.en.bin`. Folders are under `Documents/Animation Studio/pilot-eval-c085/week1-fewest-wipes/`.

| Run | Plan | Where it ended | Wall-clock (UTC) |
| --- | --- | --- | --- |
| `run1/` | `production-plan-v4.json` | **Completed** (`"result": "ok"`). Two graded rows fail | 16:17:13–17:57:50 |
| `run2/` | the same plan | **Completed.** `project.json` and the MP4 match run 1 | 17:58:30–19:32:45 |

**Plan v4.** C081 plan v3 (`6055c408…`), minus 23 wipes:

| Kept from plan v3 | Dropped |
| --- | --- |
| Opening phrases for 001–006; `"phrase": null` for 007 | Every wipe except 007 `30-title-words` |
| The same character flags | Scene 006's four wipes, so those layers are candidates |
| 007's `30-title-words` wipe, left to right | No `cueTicks`, no `cueWord`, no object `word` |

### What the plan sets

| Setting | Plan v4 (run 1) |
| --- | --- |
| Scene cues | Opening phrases for 001–006; `"phrase": null` for 007. No `cueTicks` or `cueWord` |
| Object words | None |
| Character flags | The same layers as C081 plan v3 |
| Reveals | One: 007 `30-title-words`, wipe left to right. The other 23 plan-v3 wipes are absent |

No reveal is taken from the approved cut. The run log's seven cue entries are phrase cues with `setByHand: false`.

### Cues (run 1)

The cue frames match C081. `scenes.json` is the same bytes as C081 run 1 (`65910B8D…`).

| Scene | Cue frame | Set by | Opening word |
| --- | ---: | --- | --- |
| 001 | 0 | rule: first scene | 1 "The" (142.8) |
| 002 | 402 | rule: 15 frames before the opening word | 17 "So" (417.6) |
| 003 | 738 | rule: 15 frames before | 41 "The" (753.6) |
| 004 | 1095 | rule: 15 frames before | 68 "So" (1110.0) |
| 005 | 1415 | rule: 15 frames before | 89 "On" (1430.4) |
| 006 | 1686 | rule: 15 frames before | 108 "A" (1701.6) |
| 007 | 1899 | rule: after the last spoken word | none |

### Wipes the rule proposed (run 1)

From `run1/proposal.json`. Each wipe is `"setBy": "rule"`, left to right. Need and available are seconds before the wipe, then after. A scene with no block fitted with every candidate still on the pen.

| Scene | Wipes | Need / available before | After |
| --- | --- | --- | --- |
| 001 | `02-whiteboard`, `10-desk-laptop`, `11-papers-phone` | 25.19 / 10.72 | 8.27 / 10.72 |
| 002 | `10-desk-front`, `20-whiteboard` | 20.29 / 8.96 | 8.77 / 8.96 |
| 003 | `06-screen-windows`, `20-shelf-plant-mug` | 14.87 / 9.52 | 8.52 / 9.52 |
| 004 | `10-chair-desk-laptop`, `20-whiteboard`, `31-window-plant-stack` | 21.42 / 8.53 | 8.51 / 8.53 |
| 005 | `11-laptop`, `12-desk`, `13-desk-cards`, `20-window-stacks`, `30-calendar-plant-files` | 35.16 / 7.23 | 6.52 / 7.23 |
| 006 | `01-character-desk`, `20-whiteboard`, `30-window` | 17.81 / 5.68 | 3.94 / 5.68 |
| 007 | none | the scene fitted | |

Eighteen rule wipes. The plan adds one more, 007 `30-title-words`, which the rule does not propose and does not remove.

### Layers the pen draws

Reveal mode `draw` on the saved project. C081's saved project draws 18 of 42 layers. Decision 0057 calls that run 16 of 40; the counts here are the object cues.

| Scene | This run draws | C081 draws |
| --- | --- | --- |
| 001 | 2 of 5: `01-character`, `20-calendar-shelf` | 2 of 5: `01-character`, `02-whiteboard` |
| 002 | 2 of 4: `01-character`, `30-calendar-plant-shelf` | 2 of 4: the same two |
| 003 | 6 of 8: `02-head`, `04-torso`, `05-arms-hands`, `07-laptop`, `10-chair-desk`, `30-whiteboard` | 5 of 8: head, torso, arms, `06-screen-windows`, `30-whiteboard` |
| 004 | 5 of 8: `01-head`, `02-arm-mug`, `03-torso`, `04-legs`, `30-calendar-plant-files` | 4 of 8: the four character parts |
| 005 | 5 of 10: `01-head`, `02-arms-mug`, `03-torso`, `10-chair`, `40-whiteboard` | 3 of 10: the three character parts |
| 006 | 1 of 4: `31-calendar-plant-shelf-chair` | 0 of 4 |
| 007 | 2 of 3: `10-whiteboard-chair`, `20-circles` | 2 of 3: the same two |
| **Total** | **23 of 42** | **18 of 42** (the card's 16 of 40) |

### Scene rows (run 1)

From `run1/report-whole-1/motion-report.json`, which is byte-identical to `report-whole-2`. **RO** is report-only under decision 0045. Hand height is graded at 43–66% because the report is `--whole-video` (decision 0053).

| Row (gate) | 001 | 002 | 003 | 004 | 005 | 006 | 007 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Drawing share (30–80%) | 62.9% RO | 79.8% RO | 73.1% RO | 81.6% RO | 74.2% RO | 57.7% RO | 37.0% Pass |
| Hold on the finished picture (≥ 2.0 s) | 0.33 RO | 1.87 RO | 2.80 RO | 1.60 RO | 1.93 RO | 2.60 RO | 5.37 Pass |
| Longest stall (≤ 1.5 s) | 0.23 RO | 0.20 RO | 0.30 RO | 0.27 RO | 0.37 RO | 0.17 RO | 0.10 Pass |
| Speed p50 (≤ 5,700 px/s) | 1,747 Pass | 1,994 Pass | 2,990 Pass | 1,635 Pass | 1,735 Pass | 1,871 Pass | 4,627 Pass |
| Speed p90 (≤ 12,600 px/s) | 4,128 Pass | 4,873 Pass | 5,619 Pass | 3,406 Pass | 4,748 Pass | 3,459 Pass | 5,705 Pass |
| Jumps > 150 px, lift < 2 frames (0) | 0 Pass | 0 Pass | 0 Pass | 0 Pass | 0 Pass | 0 Pass | 0 Pass |
| Hand on screen (≥ 55%) | 99.2% RO | 99.3% RO | 96.6% RO | 99.2% RO | 99.5% RO | 99.2% RO | 75.0% Pass |
| Median hand height (43–66%) | 65.0% Pass | 62.5% Pass | **36.7% Fail** | 57.6% Pass | 65.8% Pass | **70.0% Fail** | 59.2% Pass |
| Character first | Pass | Pass | Pass | Pass | Pass | Pass | N/A |
| Final-frame SSIM (≥ 0.95) | 0.9987 | 0.9987 | 0.9982 | 0.9975 | 0.9962 | 0.9979 | 0.9997 |
| **Scene result** | Pass | Pass | **Fail** | Pass | Pass | **Fail** | Pass |

Scene 004's drawing share would read Fail at 80%. Scenes 001, 002, 004 and 005 would read Fail on hold at 2.0 s. Each of those scenes has word anchors, so the row cannot fail it. Scene 003 fails because `05-arms-hands` holds the hand at 22.2% for 83 frames. Scene 006 fails because `31-calendar-plant-shelf-chair` holds the hand at 70.8% for 119 frames.

### Effect against C081 run 1

Same scene, this run beside C081 run 1. A blank cell did not change at the printed precision. A result change is named.

| Row | 001 | 002 | 003 | 004 | 005 | 006 | 007 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Drawing share | 34.8% → 62.9% | | 69.2% → 73.1% | 42.8% → 81.6% | 41.0% → 74.2% | 6.6% → 57.7% | |
| Hold (s) | 4.10 → 0.33 | | 3.27 → 2.80 | 5.73 → 1.60 | 4.93 → 1.93 | 6.07 → 2.60 | |
| Longest stall (s) | 0.27 → 0.23 | | 0.20 → 0.30 | | 0.20 → 0.37 | 0.00 → 0.17 | |
| Speed p50 | 1,847 → 1,747 | | 2,638 → 2,990 | 1,721 → 1,635 | 2,027 → 1,735 | n/a → 1,871 Pass | |
| Speed p90 | 4,286 → 4,128 | | 5,554 → 5,619 | 3,784 → 3,406 | 4,001 → 4,748 | n/a → 3,459 Pass | |
| Hand on screen | 99.3% → 99.2% | | 97.6% → 96.6% | 98.6% → 99.2% | 99.1% → 99.5% | 0.0% → 99.2% | |
| Median hand height | 54.9% → 65.0% Pass | | **51.5% Pass → 36.7% Fail** | 57.8% → 57.6% Pass | 55.6% → 65.8% Pass | **n/a → 70.0% Fail** | |
| Final-frame SSIM | 0.9989 → 0.9987 | | | | | | |
| Scene result | Pass | Pass | **Pass → Fail** | Pass | Pass | **Pass → Fail** | Pass |

002 is unchanged because the rule wiped the same two layers C081 wiped. 007 is unchanged because the plan still wipes only the title and the rule adds nothing. 003 moves to Fail because the pen draws the arms, the laptop and the chair instead of the screen. 006 moves to Fail because the pen draws the calendar group; C081 wiped every layer, so its hand height was `na`.

### Start rows (run 1)

Scored under decisions 0045 and 0052, from the `--whole-video` report. **Gap** is the video start minus the word start, in frames. An object with no word is not in this table; 007's three objects read "not tied to a word". The approved-start columns are absent, as decision 0052 requires.

| Scene | Object | Word (index) | Word frame | Video start | Gap | Row |
| --- | --- | --- | ---: | ---: | ---: | --- |
| 001 | `01-character` | The (1) | 142 | 144 | +2 | Pass |
| 001 | `11-papers-phone` | The (1) | 142 | 144 | +2 | Pass |
| 001 | `02-whiteboard` | The (1) | 142 | 149 | +7 | Pass |
| 001 | `10-desk-laptop` | The (1) | 142 | 152 | +10 | Pass |
| 001 | `20-calendar-shelf` | The (1) | 142 | 278 | +136 | Pen wait |
| 002 | `10-desk-front` | So (17) | 417 | 418 | +1 | Pass |
| 002 | `01-character` | So (17) | 417 | 424 | +7 | Pass |
| 002 | `20-whiteboard` | So (17) | 417 | 426 | +9 | Pass |
| 002 | `30-calendar-plant-shelf` | So (17) | 417 | 568 | +151 | Pen wait |
| 003 | `06-screen-windows` | The (41) | 753 | 761 | +8 | Pass |
| 003 | `20-shelf-plant-mug` | The (41) | 753 | 767 | +14 | Pass |
| 003 | `02-head` | The (41) | 753 | 768 | +15 | Pass |
| 003 | `04-torso` | The (41) | 753 | 787 | +34 | Pen wait |
| 003 | `05-arms-hands` | The (41) | 753 | 824 | +71 | Pen wait |
| 003 | `07-laptop` | The (41) | 753 | 920 | +167 | Pen wait |
| 003 | `10-chair-desk` | The (41) | 753 | 945 | +192 | Pen wait |
| 003 | `30-whiteboard` | — | — | — | — | Too small to measure |
| 004 | `01-head` | So (68) | 1110 | 1112 | +2 | Pass |
| 004 | `10-chair-desk-laptop` | So (68) | 1110 | 1112 | +2 | Pass |
| 004 | `20-whiteboard` | So (68) | 1110 | 1120 | +10 | Pass |
| 004 | `31-window-plant-stack` | So (68) | 1110 | 1122 | +12 | Pass |
| 004 | `02-arm-mug` | So (68) | 1110 | 1127 | +17 | Pen wait |
| 004 | `03-torso` | So (68) | 1110 | 1162 | +52 | Pen wait |
| 004 | `04-legs` | So (68) | 1110 | 1216 | +106 | Pen wait |
| 004 | `30-calendar-plant-files` | So (68) | 1110 | 1250 | +140 | Pen wait |
| 005 | `30-calendar-plant-files` | On (89) | 1430 | 1431 | +1 | Pass |
| 005 | `12-desk` | On (89) | 1430 | 1432 | +2 | Pass |
| 005 | `01-head` | On (89) | 1430 | 1433 | +3 | Pass |
| 005 | `13-desk-cards` | On (89) | 1430 | 1434 | +4 | Pass |
| 005 | `11-laptop` | On (89) | 1430 | 1437 | +7 | Pass |
| 005 | `20-window-stacks` | On (89) | 1430 | 1441 | +11 | Pass |
| 005 | `02-arms-mug` | On (89) | 1430 | 1449 | +19 | Pen wait |
| 005 | `03-torso` | On (89) | 1430 | 1469 | +39 | Pen wait |
| 005 | `10-chair` | On (89) | 1430 | 1541 | +111 | Pen wait |
| 005 | `40-whiteboard` | On (89) | 1430 | 1553 | +123 | Pen wait |
| 006 | `01-character-desk` | A (108) | 1701 | 1706 | +5 | Pass |
| 006 | `31-calendar-plant-shelf-chair` | A (108) | 1701 | 1707 | +6 | Pass |
| 006 | `20-whiteboard` | A (108) | 1701 | 1710 | +9 | Pass |
| 006 | `30-window` | A (108) | 1701 | 1715 | +14 | Pass |

**Totals.** 24 graded rows: 24 Pass, 0 Fail. 14 pen waits. 007's three objects are not tied to a word. 003 `30-whiteboard` is too small to measure.

**Pen waits.** Each lists the object it waited for:

| Object | Waited | For |
| --- | --- | --- |
| 001 `20-calendar-shelf` | 4.53 s | `01-character` |
| 002 `30-calendar-plant-shelf` | 5.03 s | `01-character` |
| 003 `04-torso` | 1.13 s | `02-head` |
| 003 `05-arms-hands` | 2.37 s | `04-torso` |
| 003 `07-laptop` | 5.57 s | `05-arms-hands` |
| 003 `10-chair-desk` | 6.40 s | `07-laptop` |
| 004 `02-arm-mug` | 0.57 s | `01-head` |
| 004 `03-torso` | 1.73 s | `02-arm-mug` |
| 004 `04-legs` | 3.53 s | `03-torso` |
| 004 `30-calendar-plant-files` | 4.67 s | `04-legs` |
| 005 `02-arms-mug` | 0.63 s | `01-head` |
| 005 `03-torso` | 1.30 s | `02-arms-mug` |
| 005 `10-chair` | 3.70 s | `03-torso` |
| 005 `40-whiteboard` | 4.10 s | `10-chair` |

**Against C081 run 1.** No graded start fails. Rows that changed kind:

- **001.** `20-calendar-shelf` was Pass (+1) and is a pen wait (+136). `02-whiteboard` was a pen wait (+131) and is Pass (+7). The other three starts are the same gaps.
- **002.** The same four rows, the same gaps.
- **003.** `06-screen-windows` was a pen wait (+153) and is Pass (+8). `07-laptop` was Pass (+7) and is a pen wait (+167). `10-chair-desk` was Pass (+1) and is a pen wait (+192). Head, shelf, torso and arms keep their gaps. `30-whiteboard` stays too small to measure.
- **004.** `30-calendar-plant-files` was Pass (+1) and is a pen wait (+140). The other seven starts keep their gaps.
- **005.** `10-chair` was Pass (+2) and is a pen wait (+111). `40-whiteboard` was Pass (+9) and is a pen wait (+123). The other eight starts keep their gaps.
- **006.** All four stay Pass. `01-character-desk` moves from +4 to +5, and `31-calendar-plant-shelf-chair` from +1 to +6. `20-whiteboard` stays +9 and `30-window` stays +14.

### Whole video (run 1)

`motion-report.mjs --whole-video --reference`, run twice into `run1/report-whole-1/` and `report-whole-2/`. **Whole video: Pass.**

| Check | Result |
| --- | --- |
| The first scene starts at frame 0 | Pass |
| The video runs as long as the narration | Pass: 2,156 frames against the narration's 2,156 |
| Every project scene is in the scene starts | Pass: 7 of 7 |
| Every scene in the starts is in the project | Pass: 7 of 7 |
| Every scene has its still | Pass |
| Every scene's final frame is at SSIM 0.95 or more | Pass |

### Approved-cut reference (read only)

The reference is the approved cut, `3BC8A06E…`. Segments 0 and 6 match no still, so 006 and 007 have no reference start. The baseline column is the same measures on the approved segment. It is not a gate, and it is unchanged from C081 because the approved cut did not change.

| Scene | Reference start | Production start | Difference (frames) |
| --- | ---: | ---: | ---: |
| 001 | 133 | 0 | −133 |
| 002 | 403 | 402 | −1 |
| 003 | 738 | 738 | 0 |
| 004 | 1092 | 1095 | +3 |
| 005 | 1413 | 1415 | +2 |
| 006 | — | 1686 | — |
| 007 | — | 1899 | — |

| Scene | Drawing share | Hold (s) | Stall (s) | Hand on screen | Hand height | Speed p50 / p90 |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| 001 | 69.6% | 2.43 | 0.17 | 65.6% | 52.8% | 3,489 / 10,285 |
| 002 | 56.1% | 4.43 | 0.17 | 70.9% | 65.1% | 2,965 / 9,761 |
| 003 | 58.2% | 4.47 | 0.17 | 58.5% | 54.4% | 3,795 / 10,531 |
| 004 | 69.2% | 2.80 | 0.17 | 73.1% | 48.6% | 2,987 / 8,403 |
| 005 | 47.2% | 4.10 | 0.17 | 71.1% | 43.6% | 3,305 / 13,628 |

### Time

From `run1/time-summary.md`. Artwork preparation is 0. C081's minutes are not carried over.

| Category | Minutes | Entries | Source |
| --- | ---: | ---: | --- |
| Artwork preparation | 0 | 0 | The artwork is unchanged |
| Cue timing | 0 | 0 | No cue or word was set by hand |
| Motion cleanup | 2 | 1 | Dropping 23 wipes from plan v3; 007's title wipe kept; scene 006 left to the rule |
| Revision | 0 | 0 | |
| **Total hands-on** | **2** | **1** | |

- **Render wait, run 1 (100.35 minutes).** Transcription 0.09, the seven fits 90.89 (scene 005's search 73.38), freeze 0.01, export 5.37, the report 3.98. Other steps are 0.26 minutes and are in neither total.
- **Outside the run log.** The two `--whole-video --reference` reports took 6.14 and 6.09 minutes (`run-stats.json`; peak memory about 1.4 GiB).

### Report repeatability

The two `--whole-video --reference` passes are byte-identical in all five report files. Only `run-stats.json` differs (368,425 ms and 365,519 ms).

### Export repeatability

Run 2 is the same plan into `run2/`. `project.json` and `week1_full.mp4` are the same bytes as run 1. `proposal.json`, `words.json`, `scenes.json` and the built-in `motion-report.json` match as well. The first file that differs is `run-log.json`, in its wall-clock fields.

### Evidence and hashes

Paths are under `Documents/Animation Studio/pilot-eval-c085/week1-fewest-wipes/`. SHA-256.

| File | SHA-256 |
| --- | --- |
| `production-plan-v4.json` | `E8FB8EB96C92CA3C261E29670AE3C3F7916C6E0F16A00B4150234420C457A038` |
| `run1/run-log.json` (`ok`) | `5319C051E0ED46F0944BF3031F29DC45F4C070D11695E6DB8D36DFAF86649406` |
| `run1.log` | `BD6F50DDFBCBED71137CE84739A89CC5BC0029F44D438D4F2F5CE11A4EAE7401` |
| `run1/words.json` (same bytes as C063, C070, C077 and C081) | `774B74F91A7385C6BBC511A5F2C04718F303256067E4515ED43C710C9E23890B` |
| `run1/proposal.json` | `89F7EAC9B167F8373BE103CA081867111BF5DDBBB5AA403DDA22E9C03F4B86C8` |
| `run1/week1_full.mp4` | `E17052056589B2F435B0432FC2B5D550FB54FEC88452A17037F33D1C2DE59C48` |
| `run1/project/project.json` | `5EB7E5D474DC2E2AF4121DA2B8D16CCFBCF27B4A6E0B659AC30A844E34D19A74` |
| `run1/scenes.json` (same bytes as C081 run 1) | `65910B8D0616D4150F117818F34D4F9BA4B8F430C979951797D4EF414AAAA7A9` |
| `run1/report/motion-report.json` | `B7F601E940F0DCBDE6730D82010DC38DC9D05FBCE9211B3EFC88DD95D1E71179` |
| `run1/report/motion-report.md` | `963B3905A60BB51A50E56FEC4E968708A9430FF9CA93751A432C059EC0BD4162` |
| `run1/report-whole-{1,2}/motion-report.json` | `075DF2AFC29711E237EACB3B55D54204DF1A719AB3DD8824314C0D36968A4A6C` |
| `run1/report-whole-{1,2}/motion-report.md` | `DE63C6F515F32EFD1F911D5FE1F354C5E61C1BF5B29C0E4EC7F276277720175F` |
| `contact-sheet.png` (both whole-video reports) | `8792CA4897B6ED6E447EE9A78A60F442749B8BA32AC94821AB104596C758975B` |
| `flagged-frames.png` (both) | `52A932AB1D890504073FC03D71EDC423AD5ECB05917CB576519556C581D1C2ED` |
| `flagged-frames.json` (both) | `55FE07DBEBA792F8E35C3FDAA27F4B2A372716E5E2A5C22819A8D724A350CC00` |
| `run1/time-log.json` (1 entry) | `CA3C47726081F2BB065E0FCD710D67081B6B9CFBBEAC89CD7DDB040B93702EEF` |
| `run1/time-summary.md` | `F40C67562EDC05169D1EF62E2C5E2CBA6586EF35D6BA4F5E22C4A8960BA5762E` |
| `run2/run-log.json` (`ok`; wall-clock differs from run 1) | `2A4D57A385F9426D6373FC60438E2CD31F8653E69F36437382AF547A2BFF92F5` |
| `run2.log` | `15BBEFF2F7FE768F99BBE26CAB827BDB628298706743337A4E1C461D28FADD9F` |
| `run2/proposal.json` (same bytes as run 1) | `89F7EAC9B167F8373BE103CA081867111BF5DDBBB5AA403DDA22E9C03F4B86C8` |
| `run2/week1_full.mp4` (same bytes as run 1) | `E17052056589B2F435B0432FC2B5D550FB54FEC88452A17037F33D1C2DE59C48` |
| `run2/project/project.json` (same bytes as run 1) | `5EB7E5D474DC2E2AF4121DA2B8D16CCFBCF27B4A6E0B659AC30A844E34D19A74` |

The run log's input hashes match the manifest: PSD `F8BB498A…`, narration `673074C2…`, hand `82224226…`.

### Card #177 acceptance criteria

| Criterion | Status |
| --- | --- |
| Plan v4, both run logs and the proposals are recorded with hashes. No cue is set by hand, and the only approved-cut input is the reference | **Met.** Plan v4, both run logs and the proposal are above. All 7 cue entries on each run are phrase cues. The approved cut was read only by `--reference` |
| The scorecard names every wipe the rule proposed, and the layers the pen draws in each scene beside C081's | **Met**, above. 23 of 42 drawn, beside C081's 18 of 42 (the card's 16 of 40) |
| Every scene's graded rows, start rows, pen waits, report-only rows, final-frame SSIM and reference columns are on the scorecard beside C081's, with each row's effect named | **Met**, above |
| Both produce runs give byte-identical `project.json` and MP4, or the record names the first file that differs | **Met.** Both files match. The run logs differ in wall-clock fields |
| The time summary gives hands-on minutes by category and in total, with render wait apart, all traced to `time-log.json` and `run-log.json` | **Met**, above |
| The decision record states Pass or Fail and names any refusal or failing row. Decisions 0049, 0054 and 0056 are unchanged | **Met.** Decision 0059: Fail. No refusal. Failing rows: 003 and 006 median hand height. 0049, 0054 and 0056 unchanged |
| No code, threshold, rule or art changes in this card | **Met.** Docs only |

### Not verified

- **How the cut looks.** Nobody has watched it. The Fail and every row are the report's.

## Wave 8 Brightwell full production (C087) — **Fail (2026-11-23)**

Card: [C087 - Produce the whole Brightwell render and record its result and time](https://github.com/GHolmesDesigns/animation-studio/issues/179). Decision record: [`0061-c087-brightwell-production-result.md`](../decisions/0061-c087-brightwell-production-result.md) (proposed). It cites decisions [0002](../decisions/0002-measure-revision-before-full-production.md), [0047](../decisions/0047-propose-scene-cues-and-object-words-from-the-narration.md), [0050](../decisions/0050-trace-a-layer-drawn-only-in-coloured-lines.md), [0056](../decisions/0056-c081-week1-clear-rerun-result.md), [0059](../decisions/0059-c085-week1-fewest-wipes-result.md) and [0060](../decisions/0060-skip-path-tracing-for-plan-reveals.md) and does not change them. C085's rows above stay as scored.

**Result: Fail.** Run 3 exported on plan v2 after C089. Scenes 001, 002 and 006 fail median hand height. Scene 005's `51-logo` start fails (late by 20 frames). Whole-video checks pass. No cue was set by hand. No reference cut.

### The run

Ran `node scripts/produce.mjs <plan> --out <run folder>` from the repository, with `WHISPER_MODEL` set to the studio `models/ggml-base.en.bin`. Folders are under `Documents/Animation Studio/pilot-eval-c087/brightwell-full/`.

| Run | Plan | Where it ended | Wall-clock (UTC) |
| --- | --- | --- | --- |
| `run1/` | `production-plan-v1.json` | **Stopped** at `paths` (scene 001): `01-rain` → `input.no-line-art` | 15:35:58–15:36:00 |
| `run2-wipe-probe/` | wipe probe before C089 | **Stopped** at the same place | same day |
| `run3/` | `production-plan-v2.json` | **Exported.** Built-in report: `still.missing`. Two external `--whole-video` reports completed | 16:53:06–16:59:09 |

**Plan v2.** Plan v1 phrases, plus left-to-right wipes on the four layers that refuse path proposal (decision 0060 skips tracing them). Scene 007 uses transcribed "Plan start…". No character flags. No `cueTicks`, no `cueWord`, no object `word`.

### What the plan sets

| Setting | Plan v2 (run 3) |
| --- | --- |
| Scene cues | Opening phrases for 001–008. No `cueTicks` or `cueWord` |
| Object words | None |
| Character flags | None |
| Reveals | Four plan wipes: 001 `01-rain`, 004 `41-logo`, 005 `51-logo`, 007 `71-logo`, left to right |

All 8 cue entries on run 3 are phrase cues with `setByHand: false`.

### Cues (run 3)

| Scene | Cue frame | Set by | Opening word |
| --- | ---: | --- | --- |
| 001 | 0 | rule: first scene | 0 "One" (2.1) |
| 002 | 187 | rule: where the previous spoken word ends | 20 "Brightwell" (187.8) |
| 003 | 328 | rule: where the previous spoken word ends | 35 "just" (328.2) |
| 004 | 458 | rule: where the previous spoken word ends | 50 "Our" (458.4) |
| 005 | 585 | rule: where the previous spoken word ends | 63 "Then," (585.6) |
| 006 | 743 | rule: where the previous spoken word ends | 78 "Your" (745.5) |
| 007 | 947 | rule: where the previous spoken word ends | 99 "Plan" (947.4) |
| 008 | 1068 | rule: where the previous spoken word ends | 112 "Visit" (1068.6) |

### Wipes the rule proposed (run 3)

From `run3/proposal.json`. Each density wipe is `"setBy": "rule"`, left to right. Need and available are seconds before the wipe, then after.

| Scene | Wipes | Need / available before | After |
| --- | --- | --- | --- |
| 001 | `02-roof-drain`, `03-house` | 8.61 / 4.99 | 3.36 / 4.99 |
| 002 | `21-old-way` | 4.89 / 3.76 | 2.61 / 3.76 |
| 003 | `32-options`, `33-laptop` | 9.70 / 3.47 | 2.61 / 3.47 |
| 004 | `42-truck`, `43-install` | 7.96 / 3.39 | 2.40 / 3.39 |
| 005 | `53-tech` | 7.71 / 4.21 | 3.87 / 4.21 |
| 006 | `61-savings`, `62-home` | 9.36 / 5.44 | 4.78 / 5.44 |
| 007 | none | the scene fitted | |
| 008 | `81-logo`, `82-url` | 5.61 / 2.80 | 2.74 / 2.80 |

Twelve rule wipes. The plan adds four more that decision 0060 skips at path time.

### Layers the pen draws

Reveal mode `draw` on the saved project.

| Scene | This run draws |
| --- | --- |
| 001 | 1 of 4: `04-sidwalk-flowers` |
| 002 | 2 of 3: `22-new-way`, `23-flowers` |
| 003 | 2 of 4: `31-logo`, `34-items` |
| 004 | 1 of 4: `44-raining` |
| 005 | 2 of 4: `52-house`, `54-services` |
| 006 | 2 of 4: `63-logo`, `64-sidewalk` |
| 007 | 2 of 3: `72-barrel`, `73-offer` |
| 008 | 2 of 4: `83-offer`, `84-cta` |
| **Total** | **14 of 30** |

### Scene rows (run 3)

From `run3/report-whole-1/motion-report.json`, byte-identical to `report-whole-2`. **RO** is report-only under decision 0045. Hand height is graded at 43–66% because the report is `--whole-video` (decision 0053).

| Row (gate) | 001 | 002 | 003 | 004 | 005 | 006 | 007 | 008 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Drawing share (30–80%) | 54.5% RO | 52.5% RO | 56.2% RO | 56.7% RO | 73.4% RO | 71.1% RO | 64.5% RO | 78.1% RO |
| Hold on the finished picture (≥ 2.0 s) | 2.77 RO | 2.17 RO | 1.83 RO | 1.77 RO | 1.33 RO | 1.90 RO | 1.37 RO | 0.70 RO |
| Longest stall (≤ 1.5 s) | 0.17 RO | 0.10 RO | 0.20 RO | 0.13 RO | 0.17 RO | 0.20 RO | 0.17 RO | 0.20 RO |
| Speed p50 (≤ 5,700 px/s) | 3,251 Pass | 2,199 Pass | 2,152 Pass | 2,145 Pass | 2,740 Pass | 2,352 Pass | 2,704 Pass | 2,667 Pass |
| Speed p90 (≤ 12,600 px/s) | 5,734 Pass | 4,295 Pass | 5,715 Pass | 3,803 Pass | 4,810 Pass | 5,715 Pass | 5,401 Pass | 5,698 Pass |
| Jumps > 150 px, lift < 2 frames (0) | 0 Pass | 0 Pass | 0 Pass | 0 Pass | 0 Pass | 0 Pass | 0 Pass | 0 Pass |
| Hand on screen (≥ 55%) | 92.2% RO | 98.7% RO | 95.9% RO | 98.6% RO | 96.6% RO | 95.2% RO | 98.7% RO | 98.8% RO |
| Median hand height (43–66%) | **37.8% Fail** | **42.2% Fail** | 46.1% Pass | 55.1% Pass | 52.5% Pass | **35.8% Fail** | 62.4% Pass | 57.5% Pass |
| Character first | N/A | N/A | N/A | N/A | N/A | N/A | N/A | N/A |
| Final-frame SSIM (≥ 0.95) | 0.9934 | 0.9950 | 0.9923 | 0.9942 | 0.9928 | 0.9980 | 0.9943 | 0.9943 |
| **Scene result** | **Fail** | **Fail** | Pass | Pass | Pass | **Fail** | Pass | Pass |

001 fails because `04-sidwalk-flowers` holds the hand at 38.1% for 94 frames. 002 fails because `23-flowers` holds the hand at 36.1% for 21 frames. 006 fails because `64-sidewalk` holds the hand at 28.9% for 111 frames. Holds under 2.0 s in 003–008 are report-only (decision 0045).

### Start rows (run 3)

Scored under decisions 0045 and 0052. **Gap** is the video start minus the word start, in frames. The approved-start columns are absent.

| Scene | Object | Word (index) | Word frame | Video start | Gap | Row |
| --- | --- | --- | ---: | ---: | ---: | --- |
| 001 | `03-house` | One (0) | 2 | 4 | +2 | Pass |
| 001 | `02-roof-drain` | One (0) | 2 | 5 | +3 | Pass |
| 001 | `01-rain` | One (0) | 2 | 6 | +4 | Pass |
| 001 | `04-sidwalk-flowers` | One (0) | 2 | 7 | +5 | Pass |
| 002 | `21-old-way` | Brightwell (20) | 187 | 190 | +3 | Pass |
| 002 | `22-new-way` | Brightwell (20) | 187 | 194 | +7 | Pass |
| 002 | `23-flowers` | Brightwell (20) | 187 | 248 | +61 | Pen wait |
| 003 | `31-logo` | just (35) | 328 | 330 | +2 | Pass |
| 003 | `33-laptop` | just (35) | 328 | 332 | +4 | Pass |
| 003 | `32-options` | just (35) | 328 | 333 | +5 | Pass |
| 003 | `34-items` | just (35) | 328 | 365 | +37 | Pen wait |
| 004 | `42-truck` | Our (50) | 458 | 460 | +2 | Pass |
| 004 | `41-logo` | Our (50) | 458 | 461 | +3 | Pass |
| 004 | `43-install` | Our (50) | 458 | 465 | +7 | Pass |
| 004 | `44-raining` | Our (50) | 458 | 465 | +7 | Pass |
| 005 | `52-house` | Then, (63) | 585 | 592 | +7 | Pass |
| 005 | `53-tech` | Then, (63) | 585 | 592 | +7 | Pass |
| 005 | `51-logo` | Then, (63) | 585 | 605 | +20 | **Fail** |
| 005 | `54-services` | Then, (63) | 585 | 659 | +74 | Pen wait |
| 006 | `63-logo` | Your (78) | 745 | 746 | +1 | Pass |
| 006 | `62-home` | Your (78) | 745 | 747 | +2 | Pass |
| 006 | `61-savings` | Your (78) | 745 | 752 | +7 | Pass |
| 006 | `64-sidewalk` | Your (78) | 745 | 785 | +40 | Pen wait |
| 007 | `71-logo` | Plan (99) | 947 | 950 | +3 | Pass |
| 007 | `72-barrel` | Plan (99) | 947 | 955 | +8 | Pass |
| 007 | `73-offer` | Plan (99) | 947 | 1011 | +64 | Pen wait |
| 008 | `82-url` | Visit (112) | 1068 | 1071 | +3 | Pass |
| 008 | `81-logo` | Visit (112) | 1068 | 1073 | +5 | Pass |
| 008 | `83-offer` | Visit (112) | 1068 | 1079 | +11 | Pass |
| 008 | `84-cta` | Visit (112) | 1068 | 1099 | +31 | Pen wait |

**Totals.** 24 graded rows: 23 Pass, 1 Fail (`51-logo`). 6 pen waits.

**Pen waits.**

| Object | Wait | For |
| --- | ---: | --- |
| 002 `23-flowers` | 2.03 s | `22-new-way` |
| 003 `34-items` | 1.23 s | `31-logo` |
| 005 `54-services` | 2.47 s | `52-house` |
| 006 `64-sidewalk` | 1.33 s | `63-logo` |
| 007 `73-offer` | 2.13 s | `72-barrel` |
| 008 `84-cta` | 1.03 s | `83-offer` |

### Whole video (run 3)

`motion-report.mjs --whole-video` (no `--reference`), run twice into `run3/report-whole-1/` and `report-whole-2/`. Stills were copies of C086's Brightwell stills named `NNN.png` under `stills-for-report/` (produce's built-in report refused `brightwell-NNN.png`). **Whole video: Pass.**

| Check | Result |
| --- | --- |
| The first scene starts at frame 0 | Pass |
| The video runs as long as the narration | Pass: 1,173 frames against the narration's 1,173 |
| Every project scene is in the scene starts | Pass: 8 of 8 |
| Every scene in the starts is in the project | Pass: 8 of 8 |
| Every scene has its still | Pass |
| Every scene's final frame is at SSIM 0.95 or more | Pass |

### Time

From `run3/time-summary.md`. The PSD's build before intake is not included (C086).

| Category | Minutes | Entries | Source |
| --- | ---: | ---: | --- |
| Artwork preparation | 30 | 1 | C086 Photoshop intake |
| Cue timing | 0 | 0 | No cue or word was set by hand |
| Motion cleanup | 5 | 1 | Plan v2: four wipes after C089 |
| Revision | 0 | 0 | |
| **Total hands-on** | **35** | **2** | |

- **Render wait, run 3 (5.89 minutes).** Fits 3.11, export 2.78, freeze 0.01, report 0.00 (stopped). Other steps 0.16 minutes.
- **Outside the run log.** The two `--whole-video` reports took 2.40 and 2.35 minutes (`run-stats.json`; peak memory about 1.1 GiB).

### Report repeatability

The two `--whole-video` passes are byte-identical in all five report files. Only `run-stats.json` differs (143,772 ms and ~140,782 ms).

### Evidence and hashes

Paths are under `Documents/Animation Studio/pilot-eval-c087/brightwell-full/`. SHA-256.

| File | SHA-256 |
| --- | --- |
| `production-plan-v1.json` | `4C1DAE2164100189FF241C3909C7303034A5172E13411C4CE92F5934B4096027` |
| `production-plan-v2.json` | `36ABC220D2FEFECD2044B447CB0D5A73285F3643FC695DF6C4385E12E22B59ED` |
| `run1/run-log.json` (`stopped`) | `328878B755517C3940EE0675D9E969F4971B8FC7AE9B3AA6F5671BD07327FFE3` |
| `run3/run-log.json` (`stopped` at built-in report; export ok) | `BAA09DB1979F02E354ECFF1A7E97A9435B87257FA296D6809D154E7FFE67F85C` |
| `run3.log` | `477C6E1E4F056FFDF3246EAA8A0BDAF06F5B3E63BB116528A91083148BDBE24B` |
| `run3/proposal.json` | `268DE832E41E096B184891C49013762AE31A8D482613C83588F176E7F78B21D6` |
| `run3/brightwell_full.mp4` | `F0F17788EE5CA71061E0DD73D8901A8675E5A93E89E477FCFD47113F6BC1D240` |
| `run3/project/project.json` | `4934AA155BAFAF56EE28454896AF29ACC54B3861C825D3617C4E533A68660A35` |
| `run3/scenes.json` | `F9135E6B0D6DFCE61B330BE31ECBD9E4AA84910AB2DFFDEE66F2A12F5DEB431B` |
| `run3/report-whole-{1,2}/motion-report.json` | `29A5691906F4CB9F5CCFD3C84968590D1BB21E4709813917A911F6240BDFC07A` |
| `run3/report-whole-{1,2}/motion-report.md` | `B1AE793C7D0FD1AAB00933F9C4C5C13A63729D7337FA3DBE948E50D981793443` |
| `contact-sheet.png` (both) | `CE51DF0471C8E487DA9D7D1530CA02899E937AF05F1FDBB2179BE25E0CC6A105` |
| `flagged-frames.png` (both) | `98694BDCFDB74E92EB85C99761E749C1E69712B374228479A4A34DE67F95A39D` |
| `flagged-frames.json` (both) | `09C17D7BCC94143A9A05CF8D2BD8ABB36C11777B162E3A47D29154E0195C065B` |
| `run3/time-log.json` (2 entries) | `39D9D6D1CF5F536DE88D044CB0DD28DC6DCBFB23CD495F36E2CBFBF32313D537` |
| `run3/time-summary.md` | `9F8772C06D570F8DE3627B2EC63EB75CA632F9EF030E63DC3C789A760E1BE203` |

### Card #179 acceptance criteria

| Criterion | Status |
| --- | --- |
| The plan, the run log and the proposal are recorded with hashes. No cue is set by hand, and no reference-cut timing is used | **Met.** Plans, run logs and proposal above. All cues are phrases. No `--reference` |
| The cut covers every scene, and its duration matches the narration within one frame | **Met.** 8 scenes; 1,173 frames |
| Every scene's graded rows, start rows, pen waits, report-only rows and final-frame SSIM are on the scorecard, with rule wipes and pen-drawn layers | **Met**, above |
| The time summary gives Brightwell's hands-on minutes by category from C086's intake, with render wait apart and pre-intake PSD named as not included | **Met**, above |
| The decision record states Pass or Fail, and names any refusal or failing row. No earlier decision is changed | **Met.** Decision 0061: Fail. Failing rows named. 0002, 0047, 0050, 0056, 0059, 0060 unchanged |
| No code, threshold or rule changes in this card, and no Brightwell art or audio is committed | **Met.** Docs only. C089 was a separate card |

### Not verified

- **How the cut looks.** Nobody has watched it. The Fail and every row are the report's.

## Wave 8 Brightwell revision (C088) — **Not run (2026-11-23)**

Card: [C088 - Revise the Brightwell render from Bulb & Board's feedback and record its time](https://github.com/GHolmesDesigns/animation-studio/issues/180). Decision record: [`0062-c088-brightwell-revision-not-run.md`](../decisions/0062-c088-brightwell-revision-not-run.md) (proposed). It cites decisions [0002](../decisions/0002-measure-revision-before-full-production.md), [0020](../decisions/0020-brush-mask-reveal.md), [0031](../decisions/0031-object-reveal-without-pen.md), [0045](../decisions/0045-wave4-pen-waits-and-narration-pacing-reported.md), [0047](../decisions/0047-propose-scene-cues-and-object-words-from-the-narration.md), [0058](../decisions/0058-propose-fewest-density-wipes.md), [0060](../decisions/0060-skip-path-tracing-for-plan-reveals.md) and [0061](../decisions/0061-c087-brightwell-production-result.md) and does not change them. C087's rows, result and time above stay as scored.

**Result: not run.** The brief is recorded. No plan was edited, no PSD was replaced, and produce was not started. There is no revised cut to grade.

### The brief

Passed on by the owner on 2026-11-23, before any change. Word for word:

> Thanks for the update. I’d like another pass on the linework and transitions. As elements draw on, the strokes look like a rough construction pass rather than finished artwork. Please refine the contours and keep the line weight consistent so each drawing feels polished when it resolves.
>
> The transitions also mix draw-on and wipe effects without a clear visual rule. In the barrel-selection section, for example, the hand is still moving across the screen while much of the artwork is already visible, so it doesn’t feel like the hand is causing the drawing.
>
> Please make the motion consistent: when an element is drawn, have the hand or stroke reveal it along a believable path; when moving between scenes, use a deliberate wipe that leads into the next image. Then let each finished scene settle before moving on.
>
> Please send a revised render when those changes are in.

No new voiceover. Scene 003 is the outline's "Choose Your Barrel" (the barrel-selection section). C087 wipes `32-options` and `33-laptop` there while the pen draws `31-logo` and `34-items`.

### Each change

| Change | Applied | Effect on C087's cut | Why |
| --- | --- | --- | --- |
| Refine contours and keep line weight consistent | Not applied | None | The plan has no contour or line-weight field. Draw reveal follows traced paths and horizontal fill sweeps (decision 0020). No new PSD. Code: [C090](https://github.com/GHolmesDesigns/animation-studio/issues/189) (#189) |
| Hand reveals a drawn element; wipe only between scenes; hand not still moving while art is already visible | Not applied | None | The plan can wipe or draw inside a scene. It cannot wipe only at the scene change. Forcing scene 003's wipes back to draw refuses the fit (9.70 s needed, 3.47 s available). Code: [C091](https://github.com/GHolmesDesigns/animation-studio/issues/190) (#190) |
| Let each finished scene settle before the next | Not applied | None | Hold is leftover narration time. The plan has no hold field. C087 holds are 2.77, 2.17, 1.83, 1.77, 1.33, 1.90, 1.37, 0.70 s. Same card: C091 (#190) |
| Send a revised render | Not applied | None | The owner sends the cut. There is no revised cut |

### Graded rows beside C087

No revised report. Each row below is the C087 row. The effect is the same for every one of them: **unchanged, no revised cut.**

| Rows | C087 | This revision |
| --- | --- | --- |
| Scene result | 001 Fail, 002 Fail, 003 Pass, 004 Pass, 005 Pass, 006 Fail, 007 Pass, 008 Pass | Not run |
| Median hand height | 37.8% Fail, 42.2% Fail, 46.1% Pass, 55.1% Pass, 52.5% Pass, 35.8% Fail, 62.4% Pass, 57.5% Pass | Not run |
| Speed p50, speed p90, jumps | Pass in every scene | Not run |
| Report-only rows (drawing share, hold, stall, hand on screen) | As printed in the C087 section | Not run |
| Final-frame SSIM | 0.992–0.998, all Pass | Not run |
| Start rows | 23 Pass, 1 Fail (`51-logo`, +20 frames), 6 pen waits | Not run |
| Whole video | Pass, 1,173 frames | Not run |

### Time

| | Minutes | Where |
| --- | ---: | --- |
| Revision (hands-on) | 9 | This section and decision 0062. The plan's reading of the brief. Not entered with `log-time.mjs`: that command requires a produce folder's `run-log.json`, and C088 has no run |
| Render wait | 0 | No `run-log.json` for C088. Produce was not started |
| Artwork preparation | 0 | No new PSD |

C087's time was not rewritten. Re-checked on 2026-11-23:

| File | SHA-256 | Matches the C087 section |
| --- | --- | --- |
| `run3/time-log.json` | `39D9D6D1CF5F536DE88D044CB0DD28DC6DCBFB23CD495F36E2CBFBF32313D537` | Yes |
| `run3/run-log.json` | `BAA09DB1979F02E354ECFF1A7E97A9435B87257FA296D6809D154E7FFE67F85C` | Yes |
| `run3/report-whole-1/motion-report.json` | `29A5691906F4CB9F5CCFD3C84968590D1BB21E4709813917A911F6240BDFC07A` | Yes |

### Card #180 acceptance criteria

| Criterion | Status |
| --- | --- |
| Bulb & Board's feedback is recorded word for word, with its date, before any change is made | **Met.** Quoted above. Date 2026-11-23. No plan, PSD or produce run followed |
| Each change asked for is marked applied or not applied. For a change not applied, the reason is given | **Met.** All four not applied, with reasons |
| The revised cut's graded rows are on the scorecard beside C087's, with each row's effect named | **Met.** No revised cut. Each C087 row group is listed, effect unchanged |
| Revision minutes and render wait are recorded apart, traced to `time-log.json` and `run-log.json` | **Met** as an absence. Render wait 0, no C088 run log. Revision minutes are in this section. `log-time.mjs` cannot open a folder with no run log. C087's `time-log.json` and `run-log.json` hashes are unchanged |
| C087's result, rows and time are unchanged | **Met.** Decision 0061 was not edited. The hashes above match the C087 section |

### Not verified

- **A revised picture.** None was rendered. Contour weight and the between-scene wipe are C090 and C091.

## Wave 8 Brightwell re-run (C093) — **Fail (2026-11-23)**

Card: [C093 - Produce Brightwell again and record its result beside the approved cut](https://github.com/GHolmesDesigns/animation-studio/issues/195). Decision record: [`0066-c093-brightwell-rerun-result.md`](../decisions/0066-c093-brightwell-rerun-result.md) (proposed). It cites decisions [0002](../decisions/0002-measure-revision-before-full-production.md), [0061](../decisions/0061-c087-brightwell-production-result.md), [0062](../decisions/0062-c088-brightwell-revision-not-run.md), [0063](../decisions/0063-consistent-contour-weight.md), [0064](../decisions/0064-wipe-between-scenes-and-hold.md) and [0065](../decisions/0065-reference-breaks-without-a-blank-page.md) (C092's record) and does not change them. C087's rows, result and time above stay as scored. C088's 9 minutes stay where they are.

**Result: Fail.** Plan v3 stopped at `fit` on scene 001 before export. The pen needs 8.61 s and 4.99 s is available. No in-scene reveal was added. There is no C093 cut to grade. The approved cut is reference only, scored against C087's run 3 export.

### The run

Ran `node scripts/produce.mjs <plan> --out <run folder>` from the repository at `caa0191`, with the word timings whose SHA-256 matches the C086 manifest. The folder is `Documents/Animation Studio/pilot-eval-c093/run1/`.

| Run | Plan | Where it ended | Wall-clock |
| --- | --- | --- | --- |
| `run1/` | `production-plan-v3.json` | **Stopped** at `fit` (scene 001): `duration.too-dense`. 8.61 s needed, 4.99 s available. No export | 2026-11-23, about 14 s of command time |

The stop is the message in `run1/run-log.json`:

> Scene 001: Too dense to fit at the pace ceiling within 80% of the window (4.99 s available for drawing). lyr_001_02-roof-drain: 7964.8 px needs 3.42 s; lyr_001_03-house: 5682.5 px needs 1.73 s; lyr_001_04-sidwalk-flowers: 8182.5 px needs 3.45 s. The timing was left unchanged. No layer was wiped inside the scene.

`minimumTicks` is 5,166 (8.61 s). `availableTicks` is 2,992 (4.99 s). The fit refused on that pace ceiling, so decision 0064's 15-frame hold was not reached, and scene 003 was not reached. The run is kept. No second plan was written.

### What the plan sets

| Setting | Plan v3 |
| --- | --- |
| Scene cues | Opening phrases for 001–008. No `cueTicks` or `cueWord` |
| Object words | None |
| Character flags | None |
| Reveals | None. C087's four plan wipes are not carried over |

All 8 cue entries are phrase cues with `setByHand: false`. `proposal.json` has no density-wipe block.

### Cues (run 1)

From `run1/proposal.json`. The same phrases land on the same frames as C087.

| Scene | Cue frame | Set by | Opening word |
| --- | ---: | --- | --- |
| 001 | 0 | rule: first scene | 0 "One" (2.1) |
| 002 | 187 | rule: where the previous spoken word ends | 20 "Brightwell" (187.8) |
| 003 | 328 | rule: where the previous spoken word ends | 35 "just" (328.2) |
| 004 | 458 | rule: where the previous spoken word ends | 50 "Our" (458.4) |
| 005 | 585 | rule: where the previous spoken word ends | 63 "Then," (585.6) |
| 006 | 743 | rule: where the previous spoken word ends | 78 "Your" (745.5) |
| 007 | 947 | rule: where the previous spoken word ends | 99 "Plan" (947.4) |
| 008 | 1068 | rule: where the previous spoken word ends | 112 "Visit" (1068.6) |

### Layers the pen draws, and the scene-wipe layers

From the paths step, which finished for every scene before the fit stopped. A layer in `sceneWipeLayers` comes in with the scene wipe (decision 0064). The others were accepted for the pen. None of them was fitted past scene 001, and scene 001 itself was not fitted.

| Scene | On the pen | Scene-wipe layers | Hold before the wipe |
| --- | --- | --- | --- |
| 001 | 3 of 4: `02-roof-drain`, `03-house`, `04-sidwalk-flowers` | `01-rain` (`input.no-line-art`) | Not reached |
| 002 | 3 of 3: `21-old-way`, `22-new-way`, `23-flowers` | none | Not reached |
| 003 | 4 of 4: `31-logo`, `32-options`, `33-laptop`, `34-items` | none | Not reached |
| 004 | 3 of 4: `42-truck`, `43-install`, `44-raining` | `41-logo` (`input.not-line-art`) | Not reached |
| 005 | 3 of 4: `52-house`, `53-tech`, `54-services` | `51-logo` (`input.not-line-art`) | Not reached |
| 006 | 4 of 4: `61-savings`, `62-home`, `63-logo`, `64-sidewalk` | none | Not reached |
| 007 | 2 of 3: `72-barrel`, `73-offer` | `71-logo` (`input.not-line-art`) | Not reached |
| 008 | 4 of 4: `81-logo`, `82-cta`, `83-offer`, `84-url` | none | Not reached |
| **Total** | **26 of 30** | **4** | |

### Scene rows, start rows, pen waits, whole video

Not graded. Produce stopped before export, so this run has no MP4, no final-frame SSIM and no motion rows of its own. The narration is still 1,173 frames. That length was not rendered.

### Reference columns (C087's cut)

There is no C093 picture to put beside the approved cut. The report was run on C087's run 3 export, twice, with `--whole-video --reference`. These columns are reference for C087's cut. They set no Pass or Fail. No segment and no scene is listed as unmatched.

Reference start in narration time is the approved-cut frame divided by 30, minus the offset measured at that scene (see the manifest). Production start in narration time is C087's cue frame divided by 30. The difference is production minus reference, in narration time. Scene 001's reference start is frame 0. The logo splash never settles into its own segment (decision 0065), so that start sits 2.01 s before the narration.

| Scene | Reference start | In narration time | C087 start | In narration time | Difference | Reference hand height | C087 hand height |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 001 | frame 0 | −2.01 s | frame 0 | 0.00 s | +2.01 s | 50.3% | 37.8% |
| 002 | frame 250 | 6.27 s | frame 187 | 6.23 s | −0.04 s | 37.5% | 42.2% |
| 003 | frame 382 | 10.73 s | frame 328 | 10.93 s | +0.20 s | 40.3% | 46.1% |
| 004 | frame 527 | 15.34 s | frame 458 | 15.27 s | −0.07 s | 48.2% | 55.1% |
| 005 | frame 668 | 19.54 s | frame 585 | 19.50 s | −0.04 s | 49.2% | 52.5% |
| 006 | frame 824 | 24.79 s | frame 743 | 24.77 s | −0.02 s | 48.2% | 35.8% |
| 007 | frame 1033 | 31.45 s | frame 947 | 31.57 s | +0.11 s | 52.8% | 62.4% |
| 008 | frame 1163 | 35.59 s | frame 1068 | 35.60 s | +0.01 s | 58.1% | 57.5% |

The C087 hand heights are the same report's production column. They match the C087 section above (37.8, 42.2, 46.1, 55.1, 52.5, 35.8, 62.4, 57.5). They are not re-graded here. Reference holds, from the same baseline table and not a gate, are 1.40, 1.60, 2.37, 1.30, 1.93, 2.97, 1.87 and 4.23 s.

Stills for the report are copies of C086's stills named `NNN.png` under `pilot-eval-c093/stills-for-report/`. Each copy's SHA-256 matches the manifest.

### Time

This card's hands-on time is revision only. It is the intake check, the offset measurement, plan v3, the stopped run's reading, and this record. Render wait and the two reports are not included in it. The PSD re-save and the scene 008 re-export were not given as minutes. The approved cut's hands-on time was not logged.

| Category | Minutes | Where |
| --- | ---: | --- |
| Revision | 19 | `run1/time-log.json`. This card, 21:36–21:55 |
| Artwork preparation | 0 | The re-save was not logged, and it is not estimated |
| Cue timing | 0 | No word was changed |
| Motion cleanup | 0 | No reveal was added |
| **This card, hands-on** | **19** | |

- **Render wait, run 1 (0.06 minutes).** From `run1/time-summary.md`: the refused fit is 3,751 ms. Freeze, export and the built-in report did not run. Transcription did not run; the words file was read. Other command steps are 0.16 minutes and are in neither total.
- **Outside the run log.** The two `--reference` reports took 3.39 and 3.38 minutes (`run-stats.json`; 203,269 ms and 203,027 ms; peak memory about 1.2 GiB).

C087's 35 minutes and C088's 9 minutes are unchanged. Added up here, without rewriting either record: 35 + 9 + 19 = **63** hands-on minutes. Their render waits stay in their own sections (C087 5.89 minutes, C088 none).

C087's files were re-checked on 2026-11-23 and still match that section:

| File | SHA-256 | Matches the C087 section |
| --- | --- | --- |
| `run3/time-log.json` | `39D9D6D1CF5F536DE88D044CB0DD28DC6DCBFB23CD495F36E2CBFBF32313D537` | Yes |
| `run3/run-log.json` | `BAA09DB1979F02E354ECFF1A7E97A9435B87257FA296D6809D154E7FFE67F85C` | Yes |
| `run3/report-whole-1/motion-report.json` | `29A5691906F4CB9F5CCFD3C84968590D1BB21E4709813917A911F6240BDFC07A` | Yes |

### Report repeatability

The two `--reference` passes are byte-identical in `motion-report.json`, `motion-report.md`, `contact-sheet.png`, `flagged-frames.png` and `flagged-frames.json`. Only `run-stats.json` differs.

### Evidence and hashes

Paths are under `Documents/Animation Studio/pilot-eval-c093/` unless noted. SHA-256.

| File | SHA-256 |
| --- | --- |
| `production-plan-v3.json` | `E708F644BF9D26AE19D094F6A37451449F2118BF516EE78E0BF19F8D84FA9FEB` |
| `run1/run-log.json` (`stopped`) | `E8D32CB7213FDCA422EF94F6E88673915709295E04C126D0E13502CBC4F0B422` |
| `run1/proposal.json` | `6736E9FF95AD9D97AE4C15CAF80B42086796AFAB7D693493A0C65E30C34C3F4F` |
| `run1/time-log.json` (1 entry, 19 revision minutes) | `2DD0BDF8DF08AC30A3DC7BA0D9C8A97496E3BE39B5C5C26DBCF011CB85CFC6B0` |
| `run1/time-summary.md` | `F920A873A09BBDC95219666485C975C462E9B7BA3923849931EE980292427C03` |
| `offset/measure-voiceover-offset.mjs` | `C946A4C4C5337DB00CC9728BE56EFF5B7DF510B2721619C54F057D2B59792200` |
| `offset/voiceover-offset.json` | `ACF48F42385E55202DDDB841FDE0A9606DBAA08094F7F12AA92FE8BB32D631A8` |
| `reference-for-c087/report-{1,2}/motion-report.json` | `082F1BB78B56ED757D88C0D75E8FDB1D10781A1851C933206D2F26795C8E5EC3` |
| `reference-for-c087/report-{1,2}/motion-report.md` | `7E10BFCAFC5C30F484086A9F7DF96EF53C751B6DD61A95537F40A94CB1C3A389` |
| `contact-sheet.png` (both) | `CE51DF0471C8E487DA9D7D1530CA02899E937AF05F1FDBB2179BE25E0CC6A105` |
| `flagged-frames.png` (both) | `98694BDCFDB74E92EB85C99761E749C1E69712B374228479A4A34DE67F95A39D` |
| `flagged-frames.json` (both) | `09C17D7BCC94143A9A05CF8D2BD8ABB36C11777B162E3A47D29154E0195C065B` |
| `report-1/run-stats.json` | `A8506477B395BB1F16CBAB84925FF2A11F2906C79802BE7B4BA82807E13990D0` |
| `report-2/run-stats.json` | `581AB4B36BF726DD8FD9A1E824658B9917D29B8ECB4DCA299659E95495E80EF0` |

`run1/time-log.json` and `run1/time-summary.md` hold the 19 revision minutes. `time-summary.md` is the text `log-time.mjs --summary` wrote from those two files.

### Card #195 acceptance criteria

| Criterion | Status |
| --- | --- |
| Intake passes on all 8 scenes of the current PSD, and the manifest records its new hash beside C086's | **Met.** Exit 0, "Artwork accepted". New hash `2D3BD9B7…` beside C086's `89FF20EF…` in `brightwell-full-manifest.md` |
| The manifest records the approved cut with its hash, frame count, length and maker, plus its voiceover offset at each scene and how that offset was measured | **Met.** Hash, 1,372 frames, 45.733333 s. Maker and tool were not given; the encoder tag is recorded and not treated as the maker. Offset table and the script's hash are in the manifest |
| The plan, run log and proposal are recorded with hashes. No cue is set by hand, and the plan has no in-scene reveal | **Met.** Hashes above. All eight cues `setByHand: false`. No reveal in the plan |
| Either the cut covers every scene and runs the narration's length to within one frame, or the stop names the scene, its pen time needed and the time available. In both cases every run is kept | **Met** as a stop. Scene 001, 8.61 s needed, 4.99 s available. `run1/` is kept |
| If there is a cut, every scene's graded rows, start rows, pen waits, holds, scene-wipe layers and final-frame SSIM are on the scorecard | **Met** as no cut. Scene-wipe layers are listed. Holds were not reached. No graded rows |
| Each scene's reference start, its difference from the production start in narration time, and the approved cut's median hand height are in their own columns, marked reference only. No Pass or Fail depends on them | **Met.** The table above is marked for C087's cut. No gate reads those columns |
| The time summary gives this card's revision minutes by category, with render wait listed apart. Each figure traces to `time-log.json` and `run-log.json`. C087's and C088's figures are unchanged | **Met.** 19 revision minutes. Render wait 0.06 minutes from the fit step. C087 and C088 hashes above |
| The decision record states Pass or Fail and names any stop or failing row. Decisions 0061 and 0062 and C087's scorecard section are unchanged | **Met.** Decision 0066: Fail. Stop named. No graded row. 0061, 0062 and the C087 section were not edited |
| No code, threshold or rule changes in this card, and no Brightwell art, audio or approved cut is committed | **Met.** Docs only |

### Not verified

- **How a C093 cut looks.** None was exported. The reference rows are the report's. It is also not verified whether Bulb & Board would accept a later cut.

## Wave 8 Brightwell re-run 2 (C096) — **Fail (2026-11-24)**

Card: [C096 - Produce Brightwell again under the dense finish and record its result](https://github.com/GHolmesDesigns/animation-studio/issues/202). Decision record: [`0068-c096-brightwell-rerun-2-result.md`](../decisions/0068-c096-brightwell-rerun-2-result.md). It cites decisions [0002](../decisions/0002-measure-revision-before-full-production.md), [0063](../decisions/0063-consistent-contour-weight.md), [0064](../decisions/0064-wipe-between-scenes-and-hold.md), [0066](../decisions/0066-c093-brightwell-rerun-result.md) and [0067](../decisions/0067-dense-scene-finish-trace-longest-faster.md), and changes none of them.

**Result: Fail.** Plan v3 fits all 8 scenes and exports a 1,173-frame cut, the narration's length. The whole-video checks pass, and so do speed, jumps, median hand height and final-frame SSIM. Scenes 002–008 fail object starts: 23 objects start 21–134 frames after their word. Scene 001 passes. The approved cut is reference only.

### The run

`node scripts/produce.mjs <plan> --out <run folder>` from the repository at `4017a57` (the commit that merged C095), with the word timings whose SHA-256 matches the C086 manifest. Folder: `Documents/Animation Studio/pilot-eval-c096/run1/`. Plan v3 was not edited and no cue was set by hand.

| Run | Plan | Where it ended | Wall-clock |
| --- | --- | --- | --- |
| `run1/` | `production-plan-v3.json` | Fit and export for all 8 scenes, then **stopped** at the produce report step: `still.missing` (the known still-naming mismatch). The report was run by hand on the export | export 3.58 min, 8 fits 0.50 min |

Every input matches C093: plan v3 `E708F644…`, PSD `2D3BD9B7…`, narration words `A0D485B9…`, approved cut `B149F246…`, and each of the 8 stills against the manifest. Intake was not run again. The manifest is unchanged.

### What the plan sets

As C093: opening phrases only, no `cueTicks`, no `cueWord`, no object words, no character flags and no reveals. The four scene-wipe layers (`01-rain`, `41-logo`, `51-logo`, `71-logo`) are the same as C093's. Cues are the same as C093's: 0, 187, 328, 458, 585, 743, 947 and 1068.

### Fit, scene by scene (decision 0067)

From `run1/run-log.json`. "Traced" is the share of contour length the pen draws. The rest appears when its layer finishes. C095's smoke run and C094's probe gave the same shares.

| Scene | Fit | Contours on the pen | Contours that appear instead | Traced | Pen starts after | Hold before the wipe |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 001 | dense finish | 70 | 57 | 86.9% | 0 ticks | 1.17 s |
| 002 | dense finish | 55 | 20 | 91.8% | 420 | 4.67 s |
| 003 | dense finish | 28 | 107 | 62.4% | 420 | 0.50 s |
| 004 | dense finish | 39 | 101 | 58.9% | 420 | 4.20 s |
| 005 | dense finish | 69 | 69 | 80.3% | 420 | 0.50 s |
| 006 | dense finish | 75 | 65 | 88.5% | 380 | 6.77 s |
| 007 | fits, not touched | — | — | — | 420 | 0.67 s |
| 008 | dense finish | 40 | 49 | 67.7% | 420 | 3.47 s (no wipe after) |

Holds are the report's and are report only (decision 0045). Scene 007's delay is 420 ticks, a whole number of frames.

### Scene rows

| Scene | Speed p50 | Speed p90 | Jumps over 150 px | Median hand height (band 43–66%) | Final frame SSIM | Result |
| --- | ---: | ---: | ---: | --- | ---: | --- |
| 001 | 3,250 | 7,512 | 0 | 48.9% Pass | 0.9937 | Pass, 2 pen waits |
| 002 | 3,586 | 7,498 | 0 | — | 0.9946 | **Fail** (starts) |
| 003 | 5,061 | 10,746 | 0 | 45.6% Pass | 0.9917 | **Fail** (starts) |
| 004 | 3,548 | 6,419 | 0 | — | 0.9943 | **Fail** (starts) |
| 005 | 2,893 | 5,925 | 0 | 62.5% Pass | 0.9931 | **Fail** (starts) |
| 006 | 3,705 | 9,111 | 0 | — | 0.9982 | **Fail** (starts) |
| 007 | 2,782 | 5,513 | 0 | 62.2% Pass | 0.9944 | **Fail** (starts) |
| 008 | 2,086 | 5,026 | 0 | — | 0.9553 | **Fail** (starts) |

Every speed, jump and SSIM row passes. Median hand height is graded where the report found the hand (001, 003, 005, 007) and passes. In 002, 004, 006 and 008 the report read 0% drawing share, 0% hand on screen and no hand height, though C094's frames show the hand drawing. This repeats C094's finding. It is not investigated here. Drawing share, hold, stall and hand on screen are report only in a scene tied to words, and they set no result.

### Start rows

The video start is the frame the object's first stroke appears. Pass is within 15 frames of the word (decision 0041). Late is video minus word, in frames. A scene-wipe layer starts with the scene.

| Scene | Word frame | Objects: video start (late) | Result |
| --- | ---: | --- | --- |
| 001 | 2 | `01-rain` 0 (−2) Pass; `02-roof-drain` 8 (+6) Pass; `03-house` 63 (+61) and `04-sidwalk-flowers` 107 (+105) waited for the pen, not graded | Pass |
| 002 | 187 | `21-old-way` 214 (+27); `22-new-way` 261 (+74); `23-flowers` 301 (+114) | Fail ×3 |
| 003 | 328 | `31-logo` 350 (+22); `32-options` 357 (+29); `33-laptop` 391 (+63); `34-items` 426 (+98) | Fail ×4 |
| 004 | 458 | `41-logo` 460 (+2) Pass; `42-truck` 481 (+23); `43-install` 511 (+53); `44-raining` 542 (+84) | Fail ×3 |
| 005 | 585 | `51-logo` 589 (+4) Pass; `52-house` 611 (+26); `53-tech` 656 (+71); `54-services` 719 (+134) | Fail ×3 |
| 006 | 745 | `61-savings` 766 (+21); `62-home` 809 (+64); `63-logo` 859 (+114); `64-sidewalk` 866 (+121) | Fail ×4 |
| 007 | 947 | `71-logo` 947 (0) Pass; `72-barrel` 971 (+24); `73-offer` 1005 (+58) | Fail ×2 |
| 008 | 1068 | `81-logo` 1090 (+22); `82-cta` 1128 (+60); `83-offer` 1156 (+88); `84-url` 1165 (+97) | Fail ×4 |

**23 failing rows.** The same objects fail as in C094's O+S probe (23 rows). In each scene after 001 the pen waits 21 frames after the incoming wipe (decision 0064), so the first drawn object starts 21–29 frames after its word, and the later objects on the same word start after the pen has drawn the ones before. Scene 001 has no wipe before it, and its later objects are pen waits, which are not graded (decision 0045). Scene 007 fits and was not touched, and it fails the same way (+24 and +58). The late starts do not come from the dense finish.

### Whole video

| Check | Result |
| --- | --- |
| The first scene starts at frame 0 | Pass |
| The video runs as long as the narration | Pass, 1,173 frames |
| Every project scene is in the scene starts, and the reverse | Pass, 8 of 8 |
| Every scene has its still | Pass |
| Every final frame matches its still (SSIM ≥ 0.95) | Pass. Lowest is 008 at 0.9553 |

### Reference columns (the approved cut)

Reference only. They set no Pass or Fail. The report matched all 8 scenes and listed no segment or scene as unmatched. Reference starts and the offset are C093's (the cut and its measurement are unchanged). Production start in narration time is the cue frame divided by 30. Difference is production minus reference, in narration time.

| Scene | Reference start | In narration time | C096 start | In narration time | Difference | Reference hand height | C096 hand height | Reference hold | C096 hold |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 001 | frame 0 | −2.01 s | frame 0 | 0.00 s | +2.01 s | 50.3% | 48.9% | 1.40 s | 1.17 s |
| 002 | frame 250 | 6.27 s | frame 187 | 6.23 s | −0.04 s | 37.5% | — | 1.60 s | 4.67 s |
| 003 | frame 382 | 10.73 s | frame 328 | 10.93 s | +0.20 s | 40.3% | 45.6% | 2.37 s | 0.50 s |
| 004 | frame 527 | 15.34 s | frame 458 | 15.27 s | −0.07 s | 48.2% | — | 1.30 s | 4.20 s |
| 005 | frame 668 | 19.54 s | frame 585 | 19.50 s | −0.04 s | 49.2% | 62.5% | 1.93 s | 0.50 s |
| 006 | frame 824 | 24.79 s | frame 743 | 24.77 s | −0.02 s | 48.2% | — | 2.97 s | 6.77 s |
| 007 | frame 1033 | 31.45 s | frame 947 | 31.57 s | +0.11 s | 52.8% | 62.2% | 1.87 s | 0.67 s |
| 008 | frame 1163 | 35.59 s | frame 1068 | 35.60 s | +0.01 s | 58.1% | — | 4.23 s | 3.47 s |

### How it looks

Frames from the cut and the approved cut are in `pilot-eval-c096/stills/` for the owner to judge. They are not a gate. Scene 003 (production frames 365, 430, 455 and approved frames 430, 480, 520) shows the plant leaves drawn at frame 430 while the approved cut already has the whole plant and the cup. Nobody has watched the cut for this record.

### Time

This card's hands-on time is revision only. It is the input hash check, the run, the two reports, the stills and this record. Render wait is not included. The minutes are the session running the card, not the owner's, and the owner's own minutes were not logged or estimated.

| Category | Minutes | Where |
| --- | ---: | --- |
| Revision | 14 | `run1/time-log.json`, 10:57–11:11 |
| Artwork preparation | 0 | PSD unchanged since C093 |
| Cue timing | 0 | No word was changed |
| Motion cleanup | 0 | No reveal was added |
| **This card, hands-on** | **14** | |

- **Render wait, run 1 (4.09 minutes).** From `run1/time-summary.md`: 8 fits 0.50 minutes, freeze 0.01, export 3.58, the produce report step 0.00 (it stopped at the still-naming mismatch).
- **Outside the run log.** The two `--reference` reports took 3.97 and 3.95 minutes (`run-stats.json`: 238,383 ms and 236,963 ms; peak memory about 1.1 GiB).

C087's 35, C088's 9 and C093's 19 minutes are unchanged. Added up here without rewriting any: 35 + 9 + 19 + 14 = **77** hands-on minutes. Engineering on C094 and C095 is not Brightwell revision time (decision 0002).

C087's `run3/` files and C093's `run1/` files were re-checked on 2026-11-24 and still hash to their recorded values (`run3/time-log.json` `39D9D6D1…`, `run3/run-log.json` `BAA09DB1…`, `run3/report-whole-1/motion-report.json` `29A56919…`; C093 `run1/run-log.json` `E8D32CB7…`, `proposal.json` `6736E9FF…`, `time-log.json` `2DD0BDF8…`, `time-summary.md` `F920A873…`, `project/project.json` `D2C585BD…`).

### Report repeatability

The two `--reference` passes are byte-identical in `motion-report.json`, `motion-report.md`, `contact-sheet.png`, `flagged-frames.png` and `flagged-frames.json`. Only `run-stats.json` differs. The export was run once, so MP4 repeatability is not tested here.

### Evidence and hashes

Paths are under `Documents/Animation Studio/pilot-eval-c096/`. SHA-256.

| File | SHA-256 |
| --- | --- |
| `run1/run-log.json` (`stopped` at report) | `879BBAE7C67EE1E5AFFB70B8B1B0CA3E68F2316FEF6D7E976E950C4685842DA8` |
| `run1/proposal.json` (same as C093's) | `6736E9FF95AD9D97AE4C15CAF80B42086796AFAB7D693493A0C65E30C34C3F4F` |
| `run1/brightwell_full.mp4` (1,173 frames) | `6263F2816615D2E324E01761A58964741EA888D100889344ED4C3AD4266C2C76` |
| `run1/scenes.json` | `F9135E6B0D6DFCE61B330BE31ECBD9E4AA84910AB2DFFDEE66F2A12F5DEB431B` |
| `run1/time-log.json` (1 entry, 14 revision minutes) | `D7673B54E1896E93B34EB64F3AF3D8D3428BDAF5ACE6B0824A3DD28C19C2F9F6` |
| `run1/time-summary.md` | `B3693793EF75408A68CFDD9CACFE4B422CF122571651D94F5048B30D6B23211A` |
| `report-{1,2}/motion-report.json` | `F21C9E62B2EFD26DE3ACCB23FB14FA8D52646E607380722B6DF8AAD669E4CA9E` |
| `report-{1,2}/motion-report.md` | `CEFD9787FB86F8D4DE62061C3011EA3469E77D186EA965AED97F3BA467580546` |
| `contact-sheet.png` (both) | `E6CE8AA14BF0FE2B1AC0BB34C664F5664F70A7798DEA98AA7EDA4894407C5117` |
| `flagged-frames.png` (both) | `C25FB3242AED171C805B5AD7523896C8F24A2E1C5D67ECCD8A70812DEE0BBC4B` |
| `flagged-frames.json` (both) | `49161FB9DF417046465E667B711F67C95FCF5BF7E0C2E201E654ECCE3E425F67` |
| `report-1/run-stats.json` | `29C5E773CE0CFC0A56C06632964609CDC45A843EC2D3E7DEAF166621E2D46BDB` |
| `report-2/run-stats.json` | `9E85784EEAB7A3F6D65C3181582B862CAA63F0370687BE6F5EE8365074BA3EEC` |

### Card #202 acceptance criteria

| Criterion | Status |
| --- | --- |
| Every input hash matches C093's, or the change is named and intake re-run | **Met.** All match. Intake not re-run |
| The run reaches export and covers all 8 scenes at the narration's length, or the stop names the scene and the error. Every run kept | **Met.** 1,173 frames. One run, kept |
| Each scene's graded rows, start rows, pen waits, hold, traced share, contours appearing, scene-wipe layers and SSIM are on the scorecard, with Pass or Fail and each failing row named | **Met.** Fail: 23 start rows named |
| Reference start and the approved cut's hand height are in their own columns, marked reference only | **Met** |
| The report ran twice, byte-identical apart from `run-stats.json` | **Met** |
| Time summary by category, render wait apart, earlier figures unchanged | **Met.** 14 minutes, render 4.09 minutes |
| The decision record changes none of 0002, 0063, 0064, 0066 or 0067, and C093's `run1/` files still hash to their recorded values | **Met** |
| No code, threshold, rule or art change, and no art, audio or approved cut committed | **Met.** Docs only |

### Not verified

- **How the cut looks beyond the stills named above,** and whether Bulb & Board would accept it. Nobody has watched it for this record.
- **The 0% drawing share rows** in 002, 004, 006 and 008.
- **MP4 repeatability.** The export ran once.

## Wave 8 start rule options (C097) — measured, A+L chosen (2026-11-24)

Card C097 ([#204](https://github.com/GHolmesDesigns/animation-studio/issues/204)). Read only: nothing was merged from the probe, and no code, threshold, rule or art changed. The owner chose A+L (decision 0069). Brightwell's re-run is a later card.

Inputs. C096 run 1's `project.json` SHA-256 `8E61070232114DABBA9956E318AA6BF162CE0B587971676225B116D898EA445B` (unchanged) and plan v3 `E708F644BF9D26AE19D094F6A37451449F2118BF516EE78E0BF19F8D84FA9FEB`. C096's cut `6263F281…` and `report-1/motion-report.json` `F21C9E62…` re-hashed unchanged.

How the probe works. It opens C093 run 1's saved project (C096's project before any scene was fitted) and replays produce's fit stage in memory for each timing option: scene cues, the window each scene gets, the 21-frame lead and 15-frame hold, the 0067 dense finish and `delayScenePlayback`. The baseline replay reproduces C096's `project.json` byte for byte. Each object's video start is its timeline start plus the offset the C096 report measured for that object. The report's own pen-busy test and 15-frame gate classify the row. Options C and D change only the classification: C adds a lead turn the pen is on from the scene's cue to its first stroke, D lets the first drawn object after a wipe be 36 frames late. A+L adds 21 frames to a scene-wipe layer's start. A+L is not buildable under today's rules, so it is a prediction.

### Summary

| Option | Start rows failing | Passing | Pen waits | Clears all | Stops | `project.json` SHA-256 (first 8) |
| --- | ---: | ---: | ---: | --- | --- | --- |
| baseline | 23 | 5 | 2 | no | none | 8E610702 |
| A | 3 | 9 | 18 | no | none | D6E20DB2 |
| B6 | 15 | 13 | 2 | no | none | 76971652 |
| B10 | 17 | 11 | 2 | no | none | E0F77708 |
| B15 | 22 | 6 | 2 | no | none | C23CB883 |
| C | 0 | 5 | 25 | yes | none | 8E610702 |
| D | 16 | 12 | 2 | no | none | 8E610702 |
| A+C | 3 | 9 | 18 | no | none | D6E20DB2 |
| A+D | 3 | 9 | 18 | no | none | D6E20DB2 |
| B6+C | 0 | 5 | 25 | yes | none | 76971652 |
| B10+C | 0 | 5 | 25 | yes | none | E0F77708 |
| B15+C | 0 | 5 | 25 | yes | none | C23CB883 |
| A+L | 0 | 12 | 18 | yes | none | D6E20DB2 |
| A+L+C | 0 | 12 | 18 | yes | none | D6E20DB2 |

### Per scene: pen time available, hold before the wipe, traced share of contour length

Each cell: available pen time (s) / hold before the outgoing wipe (frames) / traced share. Hold is the window less the last pen stroke. Scene 007 fits and is not touched, so it has no traced share.

| Scene | Baseline (cue f) | A (cue f) | B6 | B10 | B15 |
| --- | --- | --- | --- | --- | --- |
| 001 | 4.99 / 36 / 86.9% (0) | 4.43 / 32.6 / 79.9% (0) | 4.99 / 36 / 86.9% | 4.99 / 36 / 86.9% | 4.99 / 36 / 86.9% |
| 002 | 3.50 / 15.85 / 91.8% (187) | 3.50 / 15.85 / 91.8% (166) | 3.76 / 24.35 / 97.3% | 3.76 / 20.35 / 97.3% | 3.70 / 15.35 / 97.3% |
| 003 | 3.13 / 16.1 / 62.4% (328) | 3.13 / 16.1 / 62.4% (307) | 3.47 / 21.05 / 66.2% | 3.47 / 17.05 / 66.2% | 3.33 / 15.1 / 64.7% |
| 004 | 3.03 / 15.25 / 58.9% (458) | 3.03 / 15.25 / 58.9% (437) | 3.39 / 19.05 / 65.3% | 3.39 / 15.05 / 65.3% | 3.23 / 15.3 / 62.9% |
| 005 | 4.07 / 16.1 / 80.3% (585) | 4.13 / 15.6 / 80.8% (564) | 4.21 / 25.2 / 82.1% | 4.21 / 21.2 / 82.1% | 4.21 / 16.2 / 82.1% |
| 006 | 5.44 / 23.65 / 88.5% (743) | 5.39 / 21.65 / 88.5% (724) | 5.44 / 38.65 / 88.5% | 5.44 / 34.65 / 88.5% | 5.44 / 29.65 / 88.5% |
| 007 | 2.83 / 21.2 / fits (947) | 2.83 / 21.2 / fits (926) | 3.23 / 36.2 / fits | 3.20 / 32.2 / fits | 3.03 / 27.2 / fits |
| 008 | 2.80 / 0.25 / 67.7% (1068) | 3.36 / 6.7 / 76.9% (1047) | 2.80 / 15.25 / 67.7% | 2.80 / 11.25 / 67.7% | 2.80 / 6.25 / 67.7% |

### Every object: drift in frames from its word (video start less word start), with the result

A row marked *wait* is a pen wait, not graded (decision 0045). C and D change only how the baseline rows are classified. In C every drawn object behind the lead is a wait. In D the first drawn object after a wipe may be 36 frames late. B+C and A+C classify as C does on top of B and A. Scene-wipe layers are marked W.

| Scene | Object | Word (frame) | Baseline | A | A+L | B6 | B10 | B15 | C | D |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 001 | 04-sidwalk-flowers | One (2) | 105 wait | 95 wait | 95 wait | 105 wait | 105 wait | 105 wait | 105 wait | 105 wait |
| 001 | 03-house | One (2) | 61 wait | 52 wait | 52 wait | 61 wait | 61 wait | 61 wait | 61 wait | 61 wait |
| 001 | 02-roof-drain | One (2) | 6 pass | 6 pass | 6 pass | 6 pass | 6 pass | 6 pass | 6 pass | 6 pass |
| 001 | 01-rain W | One (2) | -2 pass | -2 pass | -2 pass | -2 pass | -2 pass | -2 pass | -2 pass | -2 pass |
| 002 | 23-flowers | Brightwell (187) | 114 FAIL | 93 wait | 93 wait | 103 FAIL | 107 FAIL | 112 FAIL | 114 wait | 114 FAIL |
| 002 | 22-new-way | Brightwell (187) | 74 FAIL | 53 wait | 53 wait | 61 FAIL | 65 FAIL | 70 FAIL | 74 wait | 74 FAIL |
| 002 | 21-old-way | Brightwell (187) | 27 FAIL | 6 pass | 6 pass | 12 pass | 16 FAIL | 21 FAIL | 27 wait | 27 pass |
| 003 | 34-items | just (328) | 98 FAIL | 77 wait | 77 wait | 93 FAIL | 97 FAIL | 99 FAIL | 98 wait | 98 FAIL |
| 003 | 33-laptop | just (328) | 63 FAIL | 42 wait | 42 wait | 51 FAIL | 55 FAIL | 59 FAIL | 63 wait | 63 FAIL |
| 003 | 32-options | just (328) | 29 FAIL | 8 wait | 8 wait | 14 pass | 18 FAIL | 23 FAIL | 29 wait | 29 FAIL |
| 003 | 31-logo | just (328) | 22 FAIL | 1 pass | 1 pass | 7 pass | 11 pass | 16 FAIL | 22 wait | 22 pass |
| 004 | 44-raining | Our (458) | 84 FAIL | 63 wait | 63 wait | 76 FAIL | 80 FAIL | 81 FAIL | 84 wait | 84 FAIL |
| 004 | 43-install | Our (458) | 53 FAIL | 32 wait | 32 wait | 43 FAIL | 47 FAIL | 51 FAIL | 53 wait | 53 FAIL |
| 004 | 42-truck | Our (458) | 23 FAIL | 2 pass | 2 pass | 8 pass | 12 pass | 17 FAIL | 23 wait | 23 pass |
| 004 | 41-logo W | Our (458) | 2 pass | -19 FAIL | 2 pass | 2 pass | 2 pass | 2 pass | 2 pass | 2 pass |
| 005 | 54-services | Then, (585) | 134 FAIL | 115 wait | 115 wait | 124 FAIL | 128 FAIL | 133 FAIL | 134 wait | 134 FAIL |
| 005 | 53-tech | Then, (585) | 71 FAIL | 50 wait | 50 wait | 55 FAIL | 59 FAIL | 64 FAIL | 71 wait | 71 FAIL |
| 005 | 52-house | Then, (585) | 26 FAIL | 5 pass | 5 pass | 11 pass | 15 pass | 20 FAIL | 26 wait | 26 pass |
| 005 | 51-logo W | Then, (585) | 4 pass | -17 FAIL | 4 pass | 4 pass | 4 pass | 4 pass | 4 pass | 4 pass |
| 006 | 64-sidewalk | Your (745) | 121 FAIL | 102 wait | 102 wait | 106 FAIL | 110 FAIL | 115 FAIL | 121 wait | 121 FAIL |
| 006 | 63-logo | Your (745) | 114 FAIL | 95 wait | 95 wait | 99 FAIL | 103 FAIL | 108 FAIL | 114 wait | 114 FAIL |
| 006 | 62-home | Your (745) | 64 FAIL | 45 wait | 45 wait | 49 FAIL | 53 FAIL | 58 FAIL | 64 wait | 64 FAIL |
| 006 | 61-savings | Your (745) | 21 FAIL | 2 pass | 2 pass | 6 pass | 10 pass | 15 pass | 21 wait | 21 pass |
| 007 | 73-offer | Plan (947) | 58 FAIL | 37 wait | 37 wait | 43 FAIL | 47 FAIL | 52 FAIL | 58 wait | 58 FAIL |
| 007 | 72-barrel | Plan (947) | 24 FAIL | 3 pass | 3 pass | 9 pass | 13 pass | 18 FAIL | 24 wait | 24 pass |
| 007 | 71-logo W | Plan (947) | 0 pass | -21 FAIL | 0 pass | 0 pass | 0 pass | 0 pass | 0 pass | 0 pass |
| 008 | 84-url | Visit (1068) | 97 FAIL | 89 wait | 89 wait | 82 FAIL | 86 FAIL | 91 FAIL | 97 wait | 97 FAIL |
| 008 | 83-offer | Visit (1068) | 88 FAIL | 76 wait | 76 wait | 73 FAIL | 77 FAIL | 82 FAIL | 88 wait | 88 FAIL |
| 008 | 82-cta | Visit (1068) | 60 FAIL | 42 wait | 42 wait | 45 FAIL | 49 FAIL | 54 FAIL | 60 wait | 60 FAIL |
| 008 | 81-logo | Visit (1068) | 22 FAIL | 1 pass | 1 pass | 7 pass | 11 pass | 16 FAIL | 22 wait | 22 pass |

### Words spoken between a scene's cue and the end of its pen lead

| Scene | Baseline | A |
| --- | --- | --- |
| 002 | Brightwell Rain | - |
| 003 | just sign up online | You |
| 004 | Our team delivers | needs. |
| 005 | Then, every | a week. |
| 006 | Your garden | leaks. |
| 007 | Plan start at | drain. |
| 008 | Visit Brightwell | is free. |

### Exports of A, B6, B10 and B15 graded with C087's gates (run with `--whole-video --reference`)

| Export | Frames | Scenes Pass / Fail | Start rows failing | Graded gates failing besides start rows | Whole video | Predicted start rows that differ from the export (frames) |
| --- | ---: | --- | ---: | --- | --- | --- |
| A | 1173 | 5 / 3 | 3 | none | pass | 3 rows: 001 03-house +1, 005 54-services -1, 008 83-offer -1 |
| B6 | 1173 | 1 / 7 | 15 | none | pass | 9 rows: 002 21-old-way +3, 003 31-logo +7, 003 32-options +1, 004 43-install +1, 005 52-house +3, 005 53-tech -1, 005 54-services -1, 006 61-savings +8, 008 81-logo +7 |
| B10 | 1173 | 1 / 7 | 17 | 005 Median hand height 66.8% | pass | 5 rows: 004 43-install +1, 005 52-house +3, 005 53-tech -1, 005 54-services -1, 006 61-savings -2 |
| B15 | 1173 | 1 / 7 | 22 | none | pass | 3 rows: 004 43-install -1, 005 53-tech -1, 005 54-services -1 |

### The 0% drawing-share rows (read only)

Run with the report's own functions (`pilot-eval-c097/zero-rows/cause.mjs`) on C096's cut. It reproduces all eight scenes' drawing shares.

| Scene | Ink at scene frame 0 | Fullest hand-free frame (scene frame) | Coverage at frame 0 | Drawing share |
| --- | ---: | --- | ---: | ---: |
| 001 | 4,218 | 32,437 (180) | 13.0% | 80.7% |
| 002 | 32,418 | 32,418 (0) | 100% | 0% |
| 003 | 22,204 | 37,736 (122) | 58.8% | 87.7% |
| 004 | 37,697 | 37,697 (0) | 100% | 0% |
| 005 | 26,452 | 30,266 (142) | 87.4% | 89.9% |
| 006 | 30,259 | 30,259 (0) | 100% | 0% |
| 007 | 25,125 | 31,437 (100) | 79.9% | 82.6% |
| 008 | 31,315 | 31,315 (0) | 100% | 0% |

The cause is the report's coverage curve, not the plan, the wipe layers or the hand mask. A scene's first frame still shows the previous scene's finished picture. In 002, 004, 006 and 008 that frame has more ink than any hand-free frame of the scene's own, so coverage is 100% at frame 0, drawing starts and ends on frame 0, and the share, hand-on-screen share and hand height read 0. The hand is on screen for 106, 95, 159 and 88 frames in those scenes. A fix is out of scope.

### Probe repeatability and hashes

The probe was run twice (`probe/run-1`, `probe/run-2`). `output.json` and `output.md` are byte-identical, and so are the B6, B10 and B15 project files and the first build's. Each export and report ran once. Paths are under `Documents/Animation Studio/pilot-eval-c097/`.

| File | SHA-256 (first 8) |
| --- | --- |
| `probe/probe.mjs` | `E9E7E4D8` |
| `probe/export.mjs` | `55224FDC` |
| `probe/run-{1,2}/output.json` | `F75AEAFF` |
| `probe/run-{1,2}/output.md` | `2E31A8F9` |
| `zero-rows/cause.mjs` | `7BA46727` |
| `zero-rows/cause.json` | `6A9157C4` |
| `probe/a/project/project.json`, MP4, report | `D6E20DB2`, `9D35624D`, `8414FE65` |
| `probe/b6/project/project.json`, MP4, report | `76971652`, `5B238DAA`, `AFB60165` |
| `probe/b10/project/project.json`, MP4, report | `E0F77708`, `A0B09AD4`, `545E80BD` |
| `probe/b15/project/project.json`, MP4, report | `C23CB883`, `C7594314`, `49EF88CF` |

### C065 and C067 plans

Their run folders are not on disk (only the card files `card-c065.md` and `card-c067.md`), so byte-identity could not be checked. Under the chosen A+L their scene cues move, so their projects would change.

### Card #204 acceptance criteria

| Criterion | Status |
| --- | --- |
| A table gives every object's start, drift and result for each option and combination, with the hashes | **Met.** Tables above. C, D and B+C classify the baseline and B rows as C or D do |
| For A and B, each scene's hold and available pen time, and any scene that stops or needs more dense finish | **Met.** No scene stops. Traced share falls in 001 under A (79.9%) and rises in 002–004 under B |
| For C and D, the project is unchanged by hash and what the report would classify differently | **Met.** `project.json` `8E610702…` as C096's. C reads 25 rows as pen waits, D reads the 7 first objects as passes |
| Every option that clears all start rows is exported and graded, each Fail named | **Partly met.** C and B+C clear by classification only. A, B6, B10 and B15 were exported and graded. A+L clears but is not buildable today, so it was not exported |
| The cause of the 0% rows is named, with the evidence | **Met** |
| A decision record states the owner's choice and what the build card changes. 0064, 0067 and 0068 not edited, in-scene wipes refused | **Met.** Decision 0069 |
| No code, threshold, rule or art changes. C096, C093 and C087's recorded files still hash to their recorded values | **Met.** Docs only |

### Not verified

- **A+L.** The hold of the three scene-wipe layers is a prediction. A's export confirms the timing it rests on (30 rows compared, 3 one frame off, no result differs).
- **How any option looks to a viewer,** and whether Bulb & Board would accept it.
- **C065 and C067 byte-identity.** Not on disk.
- **MP4 repeatability.** Each export ran once.

## Wave 8 Brightwell re-run (C099) — **Pass (2026-11-30)**

Card: [C099 - Produce Brightwell again under the word cue and record its result](https://github.com/GHolmesDesigns/animation-studio/issues/208). Decision record: [`0070-c099-brightwell-word-cue-result.md`](../decisions/0070-c099-brightwell-word-cue-result.md). It cites decisions [0041](../decisions/0041-c056-wave4-sync-conflict-policy.md), [0045](../decisions/0045-wave4-pen-waits-and-narration-pacing-reported.md), [0064](../decisions/0064-wipe-between-scenes-and-hold.md), [0067](../decisions/0067-dense-scene-finish-trace-longest-faster.md) and [0069](../decisions/0069-c097-start-rule-cue-before-word-wipe-layers-at-word.md), and changes none of them.

**Result: Pass.** All 8 scenes fit and export at 1,173 frames, the narration's length. The whole-video checks pass and no graded row fails: 12 object starts pass, 18 are pen waits, none fail. Median hand height is graded in only four scenes: in 002, 004, 006 and 008 the report finds no hand (the 0% rows below). The approved cut is reference only.

### The run

`node scripts/produce.mjs <plan> --out <run folder>` from the repository at `bbd5730` (the commit that merged C098, and the base this card's branch was cut from). Folder: `Documents/Animation Studio/pilot-eval-c099/run1/`. Plan v3 was not edited, no cue was set by hand, and every project scene has 0 in-scene reveals. `proposal.json` records `cueRule` `0069`.

| Run | Plan | Where it ended | Wall-clock |
| --- | --- | --- | --- |
| `run1/` | `production-plan-v3.json` | Fit and export for all 8 scenes, then **stopped** at the produce report step: `still.missing` (the known still-naming mismatch, exit 1). The report was run by hand on the export, twice | export 3.06 min, 8 fits 0.50 min |

Every input matches its recorded value: plan v3 `E708F644…`, PSD `2D3BD9B7…`, narration WAV `4E160ED2…`, narration words `A0D485B9…`, hand `82224226…`, approved cut `B149F246…`, and each of the 8 report stills against the manifest. Intake was not run on its own again. The manifest is unchanged.

`run1/project/project.json` (`4BF545C0…`) and `run1/brightwell_full.mp4` (`ABE6C497…`) are byte-identical to C098's ungraded smoke run. C098's folder was not reused.

### Cues, windows and fit

From `run1/proposal.json`, `run1/run-log.json` and the saved project. Cues are the ones decision 0069 predicted. Available pen time is the lesser of 80% of the window and the window less the pen lead and the 15-frame hold. "Traced" is the share of contour length the pen draws.

| Scene | Cue (frame) | Window | Available pen time | Fit | Traced | Contours on the pen | Contours that appear instead | Layers held until the word | First pen stroke (timeline frame) | Opening word (frame) |
| --- | ---: | ---: | ---: | --- | ---: | ---: | ---: | --- | ---: | ---: |
| 001 | 0 | 5.53 s | 4.43 s | dense finish | 79.9% | 54 | 73 | none | 2.1 | 2.1 |
| 002 | 166 | 4.70 s | 3.50 s | dense finish | 91.8% | 55 | 20 | none | 187.8 | 187.8 |
| 003 | 307 | 4.33 s | 3.13 s | dense finish | 62.4% | 28 | 107 | none | 328.2 | 328.2 |
| 004 | 437 | 4.23 s | 3.03 s | dense finish | 58.9% | 39 | 101 | `41-logo` | 458.4 | 458.4 |
| 005 | 564 | 5.33 s | 4.13 s | dense finish | 80.8% | 70 | 68 | `51-logo` | 585.6 | 585.6 |
| 006 | 724 | 6.73 s | 5.39 s | dense finish | 88.5% | 75 | 65 | none | 745.5 | 745.5 |
| 007 | 926 | 4.03 s | 2.83 s | fits, not touched | — | — | — | `71-logo` | 947.4 | 947.4 |
| 008 | 1047 | 4.20 s | 3.36 s | dense finish | 76.9% | 50 | 39 | none | 1068.6 | 1068.6 |

Each scene's first pen stroke starts on its opening word in the saved timeline. The report measures the first drawn object's first appearance 1 to 6 frames after the word (start rows below).

### Scene rows

| Scene | Speed p50 | Speed p90 | Jumps over 150 px | Median hand height (band 43–66%) | Final frame SSIM | Start rows | Pen waits | Result |
| --- | ---: | ---: | ---: | --- | ---: | --- | ---: | --- |
| 001 | 3,623 | 8,042 | 0 | 46.7% Pass | 0.9938 | 2 Pass | 2 | Pass |
| 002 | 3,586 | 7,498 | 0 | — | 0.9945 | 1 Pass | 2 | Pass |
| 003 | 5,064 | 10,750 | 0 | 45.6% Pass | 0.9917 | 1 Pass | 3 | Pass |
| 004 | 3,548 | 6,419 | 0 | — | 0.9942 | 2 Pass | 2 | Pass |
| 005 | 2,855 | 6,030 | 0 | 62.1% Pass | 0.9928 | 2 Pass | 2 | Pass |
| 006 | 3,705 | 9,111 | 0 | — | 0.9982 | 1 Pass | 3 | Pass |
| 007 | 2,781 | 5,505 | 0 | 62.2% Pass | 0.9942 | 2 Pass | 1 | Pass |
| 008 | 2,719 | 4,890 | 0 | — | 0.9944 | 1 Pass | 3 | Pass |

**Failing rows: none.**

Drawing share, hold, stall and hand on screen are report only in a scene tied to words (decision 0045):

| Scene | Drawing share | Hold (s) | Stall (s) | Hand on screen |
| --- | ---: | ---: | ---: | ---: |
| 001 | 80.7% | 1.03 | 0.13 | 95.6% |
| 002 | 0.0% | 4.67 | 0.00 | 0.0% |
| 003 | 87.7% | 0.50 | 0.50 | 84.3% |
| 004 | 0.0% | 4.20 | 0.00 | 0.0% |
| 005 | 90.6% | 0.47 | 0.53 | 86.3% |
| 006 | 0.0% | 6.70 | 0.00 | 0.0% |
| 007 | 82.6% | 0.67 | 0.50 | 82.2% |
| 008 | 0.0% | 4.17 | 0.00 | 0.0% |

**The 0% rows are still present** in 002, 004, 006 and 008: 0% drawing share, 0% hand on screen and no median hand height. C097 traced the cause to the report's coverage curve (the scorecard section "Wave 8 start rule options"). They are not fixed here. Scene 005's hold reads 0.47 s, one frame under 15 frames; it is report only and was not investigated.

### Start rows

The video start is the frame the report first sees the object. Pass is within 15 frames of the word (decision 0041). Drift is video minus word, in frames. A pen wait is listed and not graded (decision 0045).

| Scene | Word frame | Objects: video start (drift) | Result |
| --- | ---: | --- | --- |
| 001 | 2 | `01-rain` 0 (−2) Pass; `02-roof-drain` 8 (+6) Pass; `03-house` 53 (+51) and `04-sidwalk-flowers` 97 (+95) waited | Pass |
| 002 | 187 | `21-old-way` 193 (+6) Pass; `22-new-way` 240 (+53) and `23-flowers` 280 (+93) waited | Pass |
| 003 | 328 | `31-logo` 329 (+1) Pass; `32-options` 336 (+8), `33-laptop` 370 (+42) and `34-items` 405 (+77) waited | Pass |
| 004 | 458 | `42-truck` 460 (+2) Pass; `41-logo` 463 (+5) Pass; `43-install` 490 (+32) and `44-raining` 521 (+63) waited | Pass |
| 005 | 585 | `51-logo` 585 (0) Pass; `52-house` 590 (+5) Pass; `53-tech` 635 (+50) and `54-services` 701 (+116) waited | Pass |
| 006 | 745 | `61-savings` 747 (+2) Pass; `62-home` 790 (+45), `63-logo` 840 (+95) and `64-sidewalk` 847 (+102) waited | Pass |
| 007 | 947 | `71-logo` 947 (0) Pass; `72-barrel` 950 (+3) Pass; `73-offer` 984 (+37) waited | Pass |
| 008 | 1068 | `81-logo` 1069 (+1) Pass; `82-cta` 1110 (+42), `83-offer` 1145 (+77) and `84-url` 1157 (+89) waited | Pass |

**Against the prediction.** Decision 0069 predicted cues 0, 166, 307, 437, 564, 724, 926 and 1047, every scene fitting, and 12 passes, 18 pen waits and no failure. All of these match. 0069 calls these "28 object rows"; plan v3's scenes hold 30 objects, and 12 + 18 is 30. 0069 is not edited.

A pen wait is not graded however long it is. The longest here is 116 frames (3.9 s), `54-services` after its word.

### Whole video

| Check | Result |
| --- | --- |
| The first scene starts at frame 0 | Pass |
| The video runs as long as the narration | Pass, 1,173 frames |
| Every project scene is in the scene starts, and the reverse | Pass, 8 of 8 |
| Every scene has its still | Pass |
| Every final frame matches its still (SSIM ≥ 0.95) | Pass. Lowest is 003 at 0.9917 |

### Reference columns (the approved cut)

Reference only. They set no Pass or Fail. The report matched all 8 scenes. Reference starts and the voiceover offset are C093's. Production start in narration time is the cue frame divided by 30. Difference is production minus reference, in narration time.

| Scene | Reference start | In narration time | C099 start | In narration time | Difference | Reference hand height | C099 hand height | Reference hold | C099 hold |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 001 | frame 0 | −2.01 s | frame 0 | 0.00 s | +2.01 s | 50.3% | 46.7% | 1.40 s | 1.03 s |
| 002 | frame 250 | 6.27 s | frame 166 | 5.53 s | −0.74 s | 37.5% | — | 1.60 s | 4.67 s |
| 003 | frame 382 | 10.73 s | frame 307 | 10.23 s | −0.50 s | 40.3% | 45.6% | 2.37 s | 0.50 s |
| 004 | frame 527 | 15.34 s | frame 437 | 14.57 s | −0.77 s | 48.2% | — | 1.30 s | 4.20 s |
| 005 | frame 668 | 19.54 s | frame 564 | 18.80 s | −0.74 s | 49.2% | 62.1% | 1.93 s | 0.47 s |
| 006 | frame 824 | 24.79 s | frame 724 | 24.13 s | −0.65 s | 48.2% | — | 2.97 s | 6.70 s |
| 007 | frame 1033 | 31.45 s | frame 926 | 30.87 s | −0.59 s | 52.8% | 62.2% | 1.87 s | 0.67 s |
| 008 | frame 1163 | 35.59 s | frame 1047 | 34.90 s | −0.69 s | 58.1% | — | 4.23 s | 4.17 s |

### How it looks

**The cut was not watched.** Twelve frames were extracted to `pilot-eval-c099/stills/` (`sheet.png` lays them out): for 004, 005 and 007, the cue frame, 10 frames later, 20 frames later and 21 frames later. They show the previous picture wiping away, a page with only the hand on the frame before the word, and `41-logo`, `51-logo` and `71-logo` first on screen on the word frame (458, 585 and 947). Whether the earlier wipe and the held logos read well is not judged. The last words of the previous scene are spoken while its picture wipes away (003 "You", 004 "needs.", 005 "a week.", 006 "leaks.", 007 "drain.", 008 "is free.", from C097).

### Time

This card's hands-on time is revision only: the input hash check, the run, the stills and this record. The produce run and the wait for the two reports are not included. The minutes are the session running the card, not the owner's, and the owner's own minutes were not logged or estimated.

| Category | Minutes | Where |
| --- | ---: | --- |
| Revision | 4 | `run1/time-log.json` |
| Artwork preparation | 0 | PSD unchanged since C093 |
| Cue timing | 0 | No cue or word was changed |
| Motion cleanup | 0 | No reveal was added |
| **This card, hands-on** | **4** | |

- **Render wait, run 1 (3.56 minutes).** From `run1/time-summary.md`, read from `run-log.json`.
- **Outside the run log.** The two `--reference` reports took 3.36 and 3.39 minutes (`run-stats.json`: 201,691 ms and 203,201 ms; peak memory about 1.1 GiB).

C087's 35, C088's 9, C093's 19 and C096's 14 minutes are unchanged. Added up here without rewriting any: 35 + 9 + 19 + 14 + 4 = **81** hands-on minutes. Engineering on C097 and C098 is not Brightwell revision time (decision 0002).

C087's `run3/` files, C093's `run1/` files and C096's `run1/` files were re-hashed on 2026-11-30 and match their recorded values (C087 `time-log.json` `39D9D6D1…`; C093 `time-log.json` `2DD0BDF8…`, `time-summary.md` `F920A873…`; C096 `time-log.json` `D7673B54…`, `time-summary.md` `B3693793…`, `run-log.json` `879BBAE7…`).

### Report repeatability

The two `--reference` passes are byte-identical in `motion-report.json`, `motion-report.md`, `contact-sheet.png`, `flagged-frames.png` and `flagged-frames.json`. Only `run-stats.json` differs.

### Evidence and hashes

Paths are under `Documents/Animation Studio/pilot-eval-c099/`. SHA-256.

| File | SHA-256 |
| --- | --- |
| `run1/run-log.json` (`stopped` at report) | `5BAB0C49ED6B4D53EE30F0603A34BBE8DA8756F4C46E3E05BF99430E8DF9E263` |
| `run1/proposal.json` | `858AAABCDB4A783E4D3C30290AA4A1A2736533B55ACB0E4EE186D8377C562E0C` |
| `run1/project/project.json` | `4BF545C05D169043492CAFE12A45B54B8839EA6AC2D8FDAAE82BE3CF5A9E168C` |
| `run1/brightwell_full.mp4` (1,173 frames) | `ABE6C497694EED748D1841B247EBA3811038ECA81934B70F15587AA65859E67E` |
| `run1/scenes.json` | `B2BEEBA5B66BB7F427B39A64A47426D14529C1629DE51ED80BDDE6468A3B8A5E` |
| `run1/time-log.json` | `E12AE7EFDDE106BD65E9ECF8DECDB7C7709EC225BED5EE2AAB18CB5ABC90E5F2` |
| `run1/time-summary.md` | `63194D74160026A617B30EA5D0074739211EEACB54866C2FC465731D5EFB8A66` |
| `report-{1,2}/motion-report.json` | `778A64B759033F0E7B65AE87F9604B9060C1931D64924E08DCA44095C5191371` |
| `report-{1,2}/motion-report.md` | `934A35A27C38B17B5416F5C27E39FA902BC81C2E15079FA3AF4BB5F0658D9491` |
| `contact-sheet.png` (both) | `FE2CB86D58D5F15E8C9C298176285CC0273C12522EA9ADC40024A8FEA739905B` |
| `flagged-frames.png` (both) | `5DC47429EB29461561D297BEA92A231EB3636FB8029A59BE08E505335DD133CA` |
| `flagged-frames.json` (both) | `206BD59D2D9290F53CC1207A31840B0152BB75C0A19E62B74F104103946D8E1B` |
| `report-1/run-stats.json` | `92CA1AB165C1AF3273942E2AC36C8B7C10D49974A481D7DBFE32E1F48528304C` |
| `report-2/run-stats.json` | `2FF4D2D22524665DD77A94E2770176236404BFC524B6110F87426A8C81541329` |

### Card #208 acceptance criteria

| Criterion | Status |
| --- | --- |
| Every input hash matches the recorded value, and the run's commit is the one this card built on | **Met.** All match. `bbd5730` |
| The run reaches export at the narration's length, or stops by scene and names why. The run is kept | **Met.** 1,173 frames. One run, kept |
| Each scene's cue, window, available pen time, traced share, held layers, start rows, pen waits and final-frame SSIM. Every failing row named | **Met.** No failing row |
| Reference columns are separate and set no Pass or Fail | **Met** |
| The report ran twice, byte-identical apart from `run-stats.json` | **Met** |
| The decision record states Pass or Fail. 0041, 0045, 0064, 0067, 0069 not edited, earlier scorecard sections unchanged | **Met** |
| The time summary traces to `time-log.json` and `run-log.json`. Earlier figures unchanged | **Met** |
| No code, threshold, rule or art change, and no Brightwell file committed | **Met.** Docs only |

### Not verified

- **How the cut looks in motion,** including the earlier wipe and the held logos. Nobody has watched it for this record.
- **Whether Bulb & Board would accept it.**
- **Median hand height in 002, 004, 006 and 008,** which the report does not measure.

## Wave 8 measure after wipe (C100) — **Fail (2026-11-30)**

Card: [C100 - Measure each scene's drawing after its incoming wipe](https://github.com/GHolmesDesigns/animation-studio/issues/210). Decision record: [`0071-measure-drawing-after-scene-wipe.md`](../decisions/0071-measure-drawing-after-scene-wipe.md). It cites decisions [0041](../decisions/0041-c056-wave4-sync-conflict-policy.md), [0045](../decisions/0045-wave4-pen-waits-and-narration-pacing-reported.md), [0064](../decisions/0064-wipe-between-scenes-and-hold.md) and [0070](../decisions/0070-c099-brightwell-word-cue-result.md), and edits none of them. Decision 0070's Pass was graded by the earlier report. C099's scorecard section above is not rewritten.

**Result: Fail.** The motion report no longer treats the incoming scene wipe as the scene's own drawing. On C099's unchanged cut, scenes 002, 004, 006 and 008 now report a drawing share, hand on screen and median hand height. Scene 008's median hand height is 69.4%, outside the 43–66% band. No threshold was changed.

### The re-grade

`scripts/motion-report.mjs` twice on `pilot-eval-c099/run1/brightwell_full.mp4` with `--whole-video --reference`, into `Documents/Animation Studio/pilot-eval-c100/report-{1,2}/`. The MP4, project, scenes and stills were only read. No new export.

### Values that moved (C099 report → fixed report)

| Scene | Drawing share | Hand on screen | Median hand height | Hold (s) | Stall (s) | Speed source / p50 / p90 |
| --- | --- | --- | --- | ---: | ---: | --- |
| 001 | 80.7% → 80.7% | 95.6% → 95.6% | 46.7% Pass → 46.7% Pass | 1.03 → 1.03 | 0.13 → 0.13 | handCentroid unchanged |
| 002 | 0.0% → 72.3% | 0.0% → 99.0% | — → 51.8% Pass | 4.67 → 0.70 | 0.00 → 0.07 | penTip → handCentroid 2,829 / 5,883 |
| 003 | 87.7% → 75.4% | 84.3% → 98.0% | 45.6% Pass → 45.6% Pass | 0.50 → 0.50 | 0.50 → 0.20 | handCentroid p50/p90 unchanged |
| 004 | 0.0% → 74.8% | 0.0% → 99.0% | — → 51.9% Pass | 4.20 → 0.47 | 0.00 → 0.10 | penTip → handCentroid 3,092 / 5,737 |
| 005 | 90.6% → 79.4% | 86.3% → 98.4% | 62.1% Pass → 62.1% Pass | 0.47 → 0.47 | 0.53 → 0.13 | handCentroid p50/p90 unchanged |
| 006 | 0.0% → 81.2% | 0.0% → 96.4% | — → 48.3% Pass | 6.70 → 0.67 | 0.00 → 0.13 | penTip → handCentroid 3,663 / 5,795 |
| 007 | 82.6% → 68.6% | 82.2% → 98.8% | 62.2% Pass → 62.2% Pass | 0.67 → 0.67 | 0.50 → 0.13 | handCentroid p50/p90 unchanged |
| 008 | 0.0% → 74.6% | 0.0% → 100% | — → **69.4% Fail** | 4.17 → 0.47 | 0.00 → 0.10 | penTip → handCentroid 2,403 / 5,854 |

**Failing graded row:** scene 008 median hand height 69.4% (band 43–66%).

Unchanged: every object-start row, every pen wait, every jump count, every final-frame SSIM, whole-video checks, and every approved-cut reference measure.

### Report repeatability

The two passes are byte-identical in `motion-report.json`, `motion-report.md`, `contact-sheet.png`, `flagged-frames.png` and `flagged-frames.json`. Only `run-stats.json` differs.

### Evidence and hashes

Paths under `Documents/Animation Studio/pilot-eval-c100/` (inputs under `pilot-eval-c099/`). SHA-256.

| File | SHA-256 |
| --- | --- |
| `pilot-eval-c099/run1/brightwell_full.mp4` (unchanged) | `ABE6C497694EED748D1841B247EBA3811038ECA81934B70F15587AA65859E67E` |
| `pilot-eval-c099/run1/project/project.json` (unchanged) | `4BF545C05D169043492CAFE12A45B54B8839EA6AC2D8FDAAE82BE3CF5A9E168C` |
| `report-{1,2}/motion-report.json` | `25E8648886A13160A16EBD1D7BF8CB60A3531D587A7169A23FE1C99CC91A864A` |
| `report-{1,2}/motion-report.md` | `47048F35ADD0DF9B60F5B2721E5DAED8A9C2B6ACF11D0553A4CF85AE977519A1` |
| `contact-sheet.png` (both) | `FE2CB86D58D5F15E8C9C298176285CC0273C12522EA9ADC40024A8FEA739905B` |
| `flagged-frames.png` (both) | `4C1C0506D919E1EA9CDC396C3A85A6FD57DCA1682E210B9D3D04149CD1A10497` |
| `flagged-frames.json` (both) | `54402F37B144C0D0BAD0DDC4CB5A973EA1096C3611DDF0B1B8DA719E20969DBD` |
| `report-1/run-stats.json` | `3A725FFB745F4CEEB7F2B4D3BCE2784CBD1A139D08A9BC76A881B347B42F47B2` |
| `report-2/run-stats.json` | `F1544195E057BD1447A5B5AF194A68768D9EF9A890C8061C772C5C20648EDE04` |

### Card #210 acceptance criteria

| Criterion | Status |
| --- | --- |
| On C099's cut, scenes 002, 004, 006 and 008 report drawing share, hand on screen and median hand height above 0 / present | **Met** |
| Two-scene fuller-outgoing case: drawing starts after the wipe; share matches the scene alone | **Met** (unit tests) |
| No-wipe video and first scene unchanged byte for byte vs prior fixtures | **Met** |
| Object starts, pen waits, SSIM, jumps and whole-video on C099 unchanged | **Met** |
| Approved cut reference measures unchanged | **Met** |
| Record names every moved row with both values and Pass or Fail | **Met.** Fail: 008 hand height |
| No Brightwell art, audio or video committed | **Met** |

### Not verified

- How the cut looks in motion, and whether Bulb & Board would accept it. (Owner acceptance for this stage is recorded below; Bulb & Board is still not verified.)

## Wave 8 owner acceptance of C099's cut (2026-11-30)

Decision record: [`0072-c099-cut-accepted-timing-controls-later.md`](../decisions/0072-c099-cut-accepted-timing-controls-later.md). It cites decisions [0002](../decisions/0002-measure-revision-before-full-production.md), [0070](../decisions/0070-c099-brightwell-word-cue-result.md) and [0071](../decisions/0071-measure-drawing-after-scene-wipe.md), and edits none of them.

**The owner accepts C099's cut for this stage.** Path: `pilot-eval-c099/run1/brightwell_full.mp4`. C100's Fail (scene 008 median hand height 69.4%) does not block that acceptance. No row, threshold or export is changed.

**Timing controls** are deferred to a later phase of the project. They are not opened as a Wave 8 card from this record. (Owner acceptance for this stage is recorded below; Bulb & Board is still not verified.)

## Wave 8 owner acceptance of C099's cut (2026-11-30)

Decision record: [`0072-c099-cut-accepted-timing-controls-later.md`](../decisions/0072-c099-cut-accepted-timing-controls-later.md). It cites decisions [0002](../decisions/0002-measure-revision-before-full-production.md), [0070](../decisions/0070-c099-brightwell-word-cue-result.md) and [0071](../decisions/0071-measure-drawing-after-scene-wipe.md), and edits none of them.

**The owner accepts C099's cut for this stage.** Path: `pilot-eval-c099/run1/brightwell_full.mp4`. C100's Fail (scene 008 median hand height 69.4%) does not block that acceptance. No row, threshold or export is changed.

**Timing controls** are deferred to a later phase of the project. They are not opened as a Wave 8 card from this record.

## Wave 16 Flagship Explainer studio production (C146) — **Fail (2026-12-08)**

Card: [C146 - Produce the Flagship Explainer in the studio and record its result and time](https://github.com/GHolmesDesigns/animation-studio/issues/283). Decision record: [0085](../decisions/0085-c146-flagship-explainer-studio-production.md). It records the scope approved by [0082](../decisions/0082-wave16-flagship-explainer.md) and does not change the product, rubric, thresholds or reference rules.

**Result: Fail.** The studio export is 1,724 frames (57.467 s) at 30 fps. All six whole-video checks pass, including the duration match and final-frame SSIM. Scene 004 has one graded failure: 45-check targets "Choose" at frame 621 but has no video start (Fail); its timeline starts at frame 824. The report found no hand on screen in any production scene, so hand height is N/A in all six; the 43–66% band is unmeasured. Reference measures are shown for context only and cannot set the result.

### Studio run

All six PSD groups were imported and traced in the Studio UI. The six C145 phrases were entered in Animate and timed with the Studio's **Time to narration** action. Deliver produced projects/c146-flagship-production/renders/studio_mxf57pmr_ckk9/export.mp4 in the external run folder Documents/Animation Studio/pilot-eval-c146/run1/. The MP4 SHA-256 is 38508c6ee49d2a8423a76b6ba01f3c0a6b0f8626ea787cd00fdec46a660cb381; the project hash is 36085375efdd430a56a3a92cd0ca7c5c4be90a6914d94e43a370f61aa0202c1a.

The scene-by-scene production/reference starts and motion measures are in decision 0085. The report matched six reference segments to scenes 001–006; one final blank outro segment remained unmatched. No video or source art was committed.

### Repeatability

scripts/motion-report.mjs ran twice with the same export, project, scene starts, stills, and approved reference using --whole-video --reference. motion-report.json, motion-report.md, contact-sheet.png, flagged-frames.png, and flagged-frames.json are byte-identical; run-stats.json differs as expected. Both report folders and all hash evidence are under Documents/Animation Studio/pilot-eval-c146/run1/reports/.

### Time record

C145 did not record owner artwork-preparation minutes. C146 owner cue-timing, motion-cleanup, and revision minutes are also not recorded. The hands-on comparison with Week 1's 20 minutes is therefore unscored. Studio render wait was 3.92 minutes, measured from the render snapshot at 15:19:37 to the exported MP4 at 15:23:32 local. Motion-report computation (286.4 and 294.4 seconds) is separate.

## Wave 17 Flagship Explainer studio rerun (C155) — **Fail (2026-12-09)**

Card: [C155 - Re-run the Flagship Explainer in the studio and record its result](https://github.com/GHolmesDesigns/animation-studio/issues/323). Decision record: [0090](../decisions/0090-c155-flagship-explainer-studio-rerun.md). This records the C155 run under C146's result; it changes no thresholds or product behavior.

**Result: Fail.** Deliver exported the corrected Studio project to `pilot-eval-c155/run2/projects/c155-flagship-production/renders/studio_mxg7474n_3rbr/export.mp4`: 1,724 frames (57.467 s) at 30 fps. All whole-video checks pass. The motion report has one numeric graded failure: Scene 005 median hand height is 41.1%, below the 43% lower bound. Its drawing share, hold, stall and hand-on-screen rows are report-only under decision 0045. Scene 006 passes decision 0084's matched-reference hand-height band.

Additional owner-observed visual failure: in Scene 004, the hand floats in the scene while it is not actively drawing. This is recorded separately from the motion report's numeric gates and does not change their thresholds.

### Studio run and timing

The run started from New project in the Studio UI, used C145's six scene groups, WAV and opening phrases, and Deliver used the owner's `hand-right-marker` asset. The Studio transcribed 120 words. Scene 006's final C145 phrase is “Order your video on Fiverr.” Scene 004 picked words were retained across the second Time to narration action: 41-quick → Quick, 42-full → Full, 43-illustrated → Illustrated., 44-text → review, and 45-check → all. Their measured starts are within 3 frames of the selected word starts.

The project and all run evidence remain outside the repository under `Documents/Animation Studio/pilot-eval-c155/run2/`. Final MP4 SHA-256: `C454F2D33E1CBE2705D03235ED1B056D7F34E6ECE6A5A1E234D47A5535C339A1`. Final project `project.json` SHA-256: `05F34AA398E5BE5E6186F79B267B93B68F814AD205252CC88BE161B391A62F48`; it was rechecked after both reports and remained unchanged.

### Repeatability

The final report pair used `--whole-video --reference` against the same export, project, final scene starts, C145 stills and approved video. `motion-report.json`, `motion-report.md`, `contact-sheet.png`, `flagged-frames.png` and `flagged-frames.json` are byte-identical; only `run-stats.json` differs. Final report folders are `reports/final-run1/` and `reports/final-run2/` in the external run folder. Their hashes and per-scene comparison against C146 and the finished video are in decision 0090.

Owner-provided hands-on time: **45 minutes**. Report computation (282.8 s and 286.1 s) is separate. No artwork, audio, video or hand file was committed.

## Wave 18 Flagship Explainer studio rerun (C158) — **Fail (manual visual, 2026-12-09)**

Card: [C158 - Rerun the Flagship Explainer after hand fixes](https://github.com/GHolmesDesigns/animation-studio/issues/333). Decision record: [0092](../decisions/0092-c158-flagship-explainer-studio-rerun.md). The C158 run follows C156 and C157 and changes no thresholds or product behavior.

**Result: Fail (manual visual criterion).** All six scenes pass their numeric graded rows and the whole-video check passes. Scene 005's median hand height is 43.1%, over its 43% minimum; Scene 006 is 64.2%, within decision 0084's 43.6%–67.6% band. The separate visual review found the Scene 004 hand visible at frames 659–662 before drawing begins at frame 663. It was absent at frame 658 and again from frame 1162 through the remainder of the scene. The four-frame inactive lead-in fails C158's visual acceptance criterion. No as-run timing or artwork was changed.

### Six-scene scorecard

| Scene | Drawing share* | Hold (s)* | Stall (s)* | Hand on screen* | Speed p50 / p90 | Jumps >150 px, lift <2 frames | Median hand height | Final-frame SSIM | Numeric result |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 001 | 31.7% | 3.77 | 0.37 | 74.1% | 1208 / 1660 | 0 | 63.6% | 0.9995 | Pass |
| 002 | 38.1% | 3.47 | 0.10 | 94.7% | 3608 / 5688 | 0 | 59.9% | 0.9990 | Pass |
| 003 | 36.6% | 4.40 | 0.10 | 98.9% | 2498 / 5674 | 0 | 59.6% | 0.9996 | Pass |
| 004 | 69.0% | 4.93 | 0.87 | 99.8% | 251 / 2443 | 0 | 60.6% | 0.9993 | Pass (numeric); Fail (manual visual) |
| 005 | 37.1% | 4.67 | 0.10 | 97.9% | 3724 / 5688 | 0 | 43.1% | 0.9656 | Pass |
| 006 | 42.5% | 3.23 | 0.23 | 98.8% | 1828 / 5614 | 0 | 64.2% (0084 band) | 0.9990 | Pass |

* Drawing share, hold, stall, and hand-on-screen are report-only under decision 0045 for narration-tied scenes. No numeric graded row failed. The sole C158 failure is the manually observed Scene 004 hand during the inactive lead-in at frames 659–662; no timing changes were made.

The 1,724-frame export matches the narration at 30 fps. All six whole-video checks pass. Scene 004 picked object starts pass at +2, +3, +2, +1, and +1 frames. Scene 006's approved reference segment is 55.6%; the inclusive decision 0084 band is 43.6%–67.6%, so its 64.2% median passes. The approved cut matched six scenes; its final nine-frame clear (segment 6, frames 1765–1773) is unmatched and is listed without changing the production grade.

The fresh export was made from the copied C157 project. Immediately post-export project SHA-256 is `2C39705325DCC51059199D8A0F65B49DF31B2991AA2FF029BE605FB8F3FCC60F`; export SHA-256 is `EE3222258A05BA7BAEED9E50D8E6AAE30B083E9E81F49D736F9D45B749CF06BD`. The copied scene-start file is `E30BC0D168B480E0C53AA3B878D317526E0173FB7DB6B25B71A65246DF785610`.

### Repeatability, preserved evidence, and time

The external run folder is `C:\Users\garni\Documents\Animation Studio\pilot-eval-c158\`. Report folders `reports/final-run1/` and `reports/final-run2/` are byte-identical for `motion-report.json` (`18F6CE17532900E622210B1FF3C12CEE22C27A21409D8552AEF1A91A89981614`), `motion-report.md` (`87EFFAA7C19A56149A94C1491EAC3143486D8E91F2208ACD71C95F3DE19048F8`), `contact-sheet.png` (`21A0D9AF7F01F37ECB31985DF70D4A1098896744A3B2F1657A0E19B8EA4EE0EC`), `flagged-frames.png` (`225D33CCB4FC43D8D2BD039EC0605B3A9DEBD4BD2E87FCBC178F4EEB7D9B1379`), and `flagged-frames.json` (`A558AE580991FF29E23BC746513A6F28FE9F2650AC1F5C591312CAF62AD8D16F`). Only run stats differ: 301.297 s and 304.318 s computation time.

C155's project (`05F34AA398E5BE5E6186F79B267B93B68F814AD205252CC88BE161B391A62F48`), export (`C454F2D33E1CBE2705D03235ED1B056D7F34E6ECE6A5A1E234D47A5535C339A1`), and final report (`0EFF1501DC587625E258E3F30680D071E64F2976638518D2EC0AB7976EA557BC`) remain unchanged. Owner-provided C158 hands-on time: **45 minutes**; report computation is separate. No artwork, narration, video, or hand file was committed.

## Wave 18 Flagship Explainer studio rerun (C161) — **Fail (2026-12-13)**

Card: [C161 - Rerun the Flagship Explainer after the speech-wait and line-thickness fixes](https://github.com/GHolmesDesigns/animation-studio/issues/340). Decision record: [0094](../decisions/0094-c161-flagship-explainer-studio-rerun.md). The run follows C159 and C160 and changes no thresholds or product behavior.

**Result: Fail, both failures in Scene 005.** Its median hand height is 42.8%, under the 43% minimum (43.1% in C158), and its voice row is drawn over the music row because C157 moved that artwork up 120 px. Scene 004 passes the visual hand check. The whole-video check passes.

### Six-scene scorecard

| Scene | Drawing share* | Hold (s)* | Stall (s)* | Hand on screen* | Speed p50 / p90 | Jumps >150 px, lift <2 frames | Median hand height | Final-frame SSIM | Result |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 001 | 31.7% | 3.77 | 0.37 | 74.1% | 1204 / 1656 | 0 | 63.7% | 0.9995 | Pass |
| 002 | 35.5% | 3.47 | 0.10 | 95.8% | 3610 / 5641 | 0 | 60.7% | 0.9990 | Pass |
| 003 | 31.1% | 4.63 | 0.10 | 100.0% | 2497 / 5362 | 0 | 61.8% | 0.9996 | Pass |
| 004 | 68.1% | 4.97 | 2.97 | 37.6% | 1534 / 4416 | 0 | 63.9% | 0.9993 | Pass |
| 005 | 35.1% | 4.67 | 0.33 | 91.0% | 3159 / 5692 | 0 | 42.8% | 0.9656 | **Fail** |
| 006 | 40.0% | 3.27 | 0.27 | 98.8% | 1789 / 5036 | 0 | 64.6% (0084 band) | 0.9990 | Pass |

\* Report-only under decision 0045. Scene 004's stall and hand-on-screen values now read outside their Wave 3 gates because the hand is hidden during speech waits (decision 0093); they cannot fail the scene.

The 1,724-frame export matches the narration at 30 fps. The two report runs are byte-identical; hashes, the visual review and the line-thickness findings are in decision 0094. The run folder is `Documents/Animation Studio/pilot-eval-c161/`, outside the repository. Owner-provided hands-on time: **not recorded**. No artwork, narration, video, or hand file was committed.

## Wave 18 Flagship Explainer studio rerun (C164) — **Pass (2026-12-13)**

Card: [C164 - Rerun the Flagship Explainer after the Scene 005 and lettering fixes](https://github.com/GHolmesDesigns/animation-studio/issues/347). Decision record: [0097](../decisions/0097-c164-flagship-explainer-studio-rerun.md). The run follows C162 and C163 and changes no thresholds or product behavior.

**Result: Pass.** All six scenes and the whole-video check pass, and each final frame matches its approved still with no missing or extra ink. Scene 005's 42.2% hand height passes under decision 0095's lowered minimum, not the standard 43%.

### Six-scene scorecard

| Scene | Drawing share* | Hold (s)* | Stall (s)* | Hand on screen* | Speed p50 / p90 | Jumps >150 px, lift <2 frames | Median hand height | Final-frame SSIM | Result |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| 001 | 18.0% | 4.53 | 0.20 | 96.8% | 1187 / 1628 | 0 | 59.2% | 0.9995 | Pass |
| 002 | 35.5% | 3.47 | 0.10 | 95.8% | 3610 / 5646 | 0 | 60.7% | 0.9990 | Pass |
| 003 | 31.1% | 4.63 | 0.10 | 100.0% | 2498 / 5371 | 0 | 61.8% | 0.9996 | Pass |
| 004 | 67.8% | 5.03 | 3.10 | 37.3% | 1542 / 4481 | 0 | 64.2% | 0.9993 | Pass |
| 005 | 32.7% | 4.87 | 0.27 | 90.4% | 3159 / 5678 | 0 | 42.2% (0095 band) | 0.9996 | Pass |
| 006 | 40.0% | 3.27 | 0.27 | 98.8% | 1785 / 5037 | 0 | 64.6% (0084 band) | 0.9990 | Pass |

\* Report-only under decision 0045. Scene 001's drawing share and Scene 004's stall and hand on screen read outside their Wave 3 gates; they cannot fail a scene.

The 1,724-frame export matches the narration at 30 fps. The two report runs are byte-identical; hashes and the visual review are in decision 0097. The run folder is `Documents/Animation Studio/pilot-eval-c164/`, outside the repository. Owner-provided hands-on time: **not recorded**. No artwork, narration, video, or hand file was committed.
