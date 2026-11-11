# Pilot comparison scorecard

Sample: The Spine Week 1, scenes 003–005, time `00:00:23:21`–`00:00:56:17` at 30 fps (`HH:MM:SS:FF`)

Revision: scene 005 starts 45 frames later; foreground-card path group draws before the laptop outline

Reviewer: Garnie Holmes — **Approved**

Target: 20% less active revision time — **Approved**

Evaluation date: 2026-11-11 (C021 owner review: pilot quality rows Fail, decision 0019; C024 pen: Fail on box cut decision 0022, Partial pass on incomplete production-contour watch decision 0023; C021 timing measured; C018 Fail and C010 production-sample Fail remain on record below)

Decision records: [`0023-c024-owner-pen-review-partial-pass.md`](../decisions/0023-c024-owner-pen-review-partial-pass.md) · [`0022-c024-owner-pen-review-fail.md`](../decisions/0022-c024-owner-pen-review-fail.md) · [`0019-c021-owner-review-fail.md`](../decisions/0019-c021-owner-review-fail.md) · [`0018-c021-visual-review-not-performed.md`](../decisions/0018-c021-visual-review-not-performed.md) · [`0012-pilot-evaluation-recommendation.md`](../decisions/0012-pilot-evaluation-recommendation.md) · [`0014-prepared-art-pilot-result.md`](../decisions/0014-prepared-art-pilot-result.md) · [`0015-layer-raster-reveal-finals.md`](../decisions/0015-layer-raster-reveal-finals.md) · [`0016-matched-revision-visual-pass-timing-pending.md`](../decisions/0016-matched-revision-visual-pass-timing-pending.md) · [`0017-matched-revision-20-percent-pass.md`](../decisions/0017-matched-revision-20-percent-pass.md)

## Scoring rules

Use `Pass`, `Fail`, or `Pending` for every evidence row.

- `Pass` requires the reviewer named above and a reference to an output, time entry, or observation.
- `Fail` records the visible deviation or unacceptable behavior and any correction minutes.
- `Pending` means the input, observation, or approval is missing. It contributes no pass and keeps the overall result `Pending`.
- The current workflow and pilot workflow are scored independently on the exact approved revision. The completed MP4 is the quality baseline and is not recreated solely for timing. The pilot passes only if every required quality row passes and the agreed revision-time target is met.

## Output and baseline links

Studio artwork and local evaluation outputs stay outside the repository. Paths below are relative to the G.Holmes Designs OneDrive Week 1 root unless noted.

| Artifact | Reference | Status |
| --- | --- | --- |
| Approved baseline cut (quality reference) | `(16x9) Week 1 — The One Path I Never Tested - October 2026_video_1080.mp4`, excerpt `00:00:23:21`–`00:00:56:17` | Present — SHA-256 `3BC8A06EBD1386A0A7BA825949AD33DE13C0D2CF393833585D5033FDA37DA1FB` |
| Pilot first-cut MP4 | Local eval only: `Documents/Animation Studio/pilot-eval-c021/out/first-cut.mp4` | **Present** — 1920×1080 H.264 + AAC, 30 fps, 986 frames, 32.866667 s; SHA-256 `9371588D28D0A3964E1F0F031F72A371397AC41DCF38371CAA054C81FE57C9AA`; freeze snapshot document SHA-256 `4D022A6B889DA4607BA13D5773C2A4E38766BA04E9AA5F1A047CD813E32FB1A5` (C021 layer-reveal re-export; supersedes C018 stroke-only hashes) |
| Pilot revised-cut MP4 | Local eval only: `Documents/Animation Studio/pilot-eval-c021/out/revised-cut.mp4` | **Present** — 1920×1080 H.264 + AAC, 30 fps, 1031 frames, 34.366667 s; SHA-256 `98884C9CEE39606E00988960F5AAD2A5DB305861D7B1D186D416AC2FD2D1844B`; freeze snapshot document SHA-256 `E04B8CCE43F23E77BB7E4E27CDF21C040FCC7DA4D7881E2ABF3EEE02FD3F7F0A` |
| Current-workflow revised cut | Owner-run in the current The Spine workflow (outside repo) | **Present** — Garnie Holmes applied the C001 brief once; timed as a 5-minute sitting (2026-11-11). Cut stays outside the repository. |
| Narration WAV (manifest handoff) | `Narration handoff - 003.wav` under the Week 1 root | **Verified** — SHA-256 `AD9C3FC9F85E8D330DEACC01DB1B4757D95D6C6E8205C1E1BD3AD3B191BB584D` (5,810,850 bytes) |
| Scene 003–005 prepared handoffs + authored plans | Local eval: C010 handoffs with fixture-scale stroke plans; layer PNGs revealed at finals (decision 0015) | Observed — plans outside the repo; synthetic inter-object revision regression in CI |
| Scene 005a path proposal (production sample) | `Animation Cells/1920x1080_The_Spine_Week_01-005a.png` | C019: **38** unresolved regions (was 421); `approve()` ok after resolve; propose 414 ms. Human 30-minute clearing sitting still owner-timed. |
| Synthetic fixture contrast | `fixtures/prepared-scene` + project test for cards-before-laptop revise | Observed — CI regression for object-cue re-derivation after draw-order revise |
| C018 stroke-only cuts (historical Fail) | `Documents/Animation Studio/pilot-eval-c018/out/` | Retained — failed source fidelity (owner review, 2026-11-10). C021 cuts also failed owner review on 2026-11-11 (decision 0019) |
| C024 production-contour pen review cut | Local studio project `projects/c024_pen_review_005` (outside committed tree) | **In progress** — owner Partial pass 2026-11-11 on incomplete watch (decision 0023); finished narrated MP4 still required for Pass |

## First-cut production time log

Prepared-art pilot authoring (C018; unchanged for C021 re-export). Hands-on minutes exclude unattended waits.

| Work segment | Pilot active minutes | Notes |
| --- | ---: | --- |
| Artwork preparation (reuse C010 prepared handoffs 003–005) | < 1 | Handoffs already on disk from C010; copied into the outside-repo pilot workspace. |
| Path proposal / authored stroke plans | < 5 | Fixture-scale polylines authored from the approved stills’ layout; not a production-sample path extraction. |
| Path cleanup / region resolution | 0 | Authored plans; no proposal regions. |
| Cue timing against narration | < 1 | Scene cues 0 / 396 / 690 applied; holds pad each scene to the next cue / out-point. |
| Motion cleanup after timing | < 1 | Freeze `first_cut` and export narrated MP4. |
| **Combined first-cut active time** | **Incomplete as a production-sample figure** | Prepared-art path; not compared to full production timing (decision 0002). |

## Motion and fidelity rubric

| Required check | Pass condition | Current workflow | Pilot workflow | Evidence / correction notes |
| --- | --- | --- | --- | --- |
| Source fidelity | Final frames preserve the approved composition, character, laptop, paper-card placement, lettering, and yellow accent. | **Pass** | **Fail** | Pilot: owner review 2026-11-11 (decision 0019): only a few squares are rendered, then the PNG is displayed again. For reference, the automated check found C021 final frames mean abs error **0**, max channel delta **0** vs stills; that is because the layer PNG is shown at the end, not because the art was drawn. Current: owner-run C001 revision from the approved baseline (Garnie Holmes, 2026-11-11); brief does not change final stacking. C018 stroke-only Fail remains historical only. |
| Path direction | Each visible contour draws in a deliberate direction without an obvious backward or mid-contour start. | **Pass** | **Fail** | Pilot: owner review 2026-11-11 (decision 0019): same reason as source fidelity; there are no real contours to judge. Current: same approved contours; owner revision changes only cue and draw order. |
| Path and pass order | Contours, ink, color accents, and shading appear in the approved order; the revision changes only the named scene 005 path groups. | **Pass** | **Fail** | Both workflows: cards before laptop after revision; other cues unchanged. Pilot: owner review 2026-11-11 (decision 0019): same reason as source fidelity. `evidence.json` shows the object cue order is correct, but the renders do not draw the artwork. |
| Pen lifts | The hand lifts at intentional path boundaries and does not drag across blank space or unrelated contours. | **Pass** | **Fail** | Pilot: owner review 2026-11-11 (decision 0019): there is no pen. C024 (decision 0021) added a pen in `renderFrame`; owner re-checked 2026-11-11 on `prepared_art_first_cut` and still **Fail** (decision 0022): fixture boxes. Later the same day on production-contour cut `c024_pen_review_005`, owner scored **Partial pass** (decision 0023): the pen drew contours, but the full MP4 did not finish — not a Pass until a complete export is watched. Current: existing hand-reveal workflow on approved art. |
| Overlapping artwork | Occluded contours do not draw through the laptop, character, cards, desk, or other foreground objects; final stacking still matches `005.png`. | **Pass** | **Fail** | Pilot: owner review 2026-11-11 (decision 0019): same reason as source fidelity. Automated check only matched finals to `005.png` (mean 0) and last-frame hashes across cuts. Current: brief keeps final stacking. |
| Cue timing | Scene starts match the approved narration cues within one frame at 30 fps. | **Pass** | **Pass** | Both: scene 005 delayed 45 frames to pilot frame 735; 003 / 004 unchanged. Pilot: machine-verified (frame numbers), not owner-reviewed. |
| Revision isolation | The 45-frame scene 005 delay and named draw-order change apply; other cues and final stacking remain unchanged. | **Pass** | **Pass** | Pilot: narration byte-identical; last-frame hash match; mid-draw differs (machine-verified, not owner-reviewed). Current: owner applied only the C001 brief. |
| Reopen and recovery | Approved paths, timing, and layering persist after reopen; the original cut remains reproducible. | **Pass** | **Pass** | Pilot: first-cut re-export matched `9371588D…C9AA` (machine-verified, not owner-reviewed). Current: started from an editable copy of the approved baseline (decision 0002). |

## Revision active-time log

Run the matched revision only when both workflows are ready. Start each workflow from an editable copy of the approved baseline. Log hands-on minutes only, and pause the active timer during export, encoding, queueing, file transfer, and other unattended waits.

| Work segment | Current workflow active minutes | Pilot workflow active minutes | Notes |
| --- | ---: | ---: | --- |
| Open and recover an editable copy | 0 | 0.001 (30 ms) | Current: included in the single owner sitting (not stopwatched separately). Pilot: copy saved first-cut project, drop `renders/`. |
| Delay scene 005 by 45 frames | 0 | 0 (0 ms rounded) | Current: included in the 5-minute sitting. Pilot: `setSceneCue(scn_005, 735)`. |
| Change the scene 005 draw order | 5 | 0 (12 ms) | Current: owner (Garnie Holmes, 2026-11-11) timed the full existing-workflow C001 edit as **5** hands-on minutes in one sitting; recorded on this row as the edit work. Pilot: revise + re-derive object cues. |
| Review and correct the revised cut | 0 | 0 (0 ms rounded) | Current: included in the 5-minute sitting; no separate correction loop reported. Pilot: cue checks; no correction loop. |
| **Combined revision active time** | **5** | **0.001** | Current total = 5.0 min (owner sitting). Pilot total ≈ 42 ms on the actual C021 run. |

## Render-wait log

| Event | Current workflow wait | Pilot workflow wait | Start / end evidence |
| --- | ---: | ---: | --- |
| Revised preview or render | 0 | 2.203 min | Current: no separate render wait reported with the 5-minute edit sitting. Pilot revised MP4 encode wall-clock (unattended; 132169 ms). |
| Correction rerenders | 0 | 0 | No correction loop in either workflow. |
| **Total render wait** | **0** | **2.203 min** | Report separately; do not add to active time. |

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
| All required quality rows pass | **No.** Five pilot rows (source fidelity, path direction, path and pass order, pen lifts, overlapping artwork) are **Fail** per owner review on 2026-11-11 (decision 0019) |
| Reviewer decision | **Fail** — the reviewer watched the C021 first-cut and revised-cut MP4s. Decision 0017's Pass stays withdrawn (decision 0018). |
| Overall pilot result | **Fail** |

The timing figure is a measurement of a revision to cuts that do not draw the artwork, so it does not offset the quality Fails. Earlier failed gates (C010 / C018) stay visible below.

## Recommendation (tied to recorded results)

The matched revision gate **failed**. Active revision time is 99.98% lower than the current workflow’s 5-minute sitting, but the pilot cuts show a few squares and then the finished PNG, with no pen. Re-running the comparison needs cuts that draw the real artwork: approved path plans from the production art and a visible pen or hand. See decision 0019.

**Do not start a second full production project solely from this revision-time result.** Prospective full-production timing stays deferred to the next real project (decision 0002).

## Deferred full-production measurement

Do not rebuild the completed baseline solely to create a historical production-time number. On the next real project, prospectively record artwork preparation, cue timing, motion cleanup, revision, and render wait while the work naturally occurs. That later measurement will evaluate combined production and revision savings; it does not block this matched revision comparison.

## C010 / C019 production-sample record

The 2026-11-10 production-sample attempt on real `005a.png` recorded **812** paths and **421** unresolved regions with approval refused. C019 (2026-11-11) re-ran the same outside-repo file after junction-noise cleanup: **227** paths, **38** unresolved regions (all `t-junction`), propose wall time **414 ms**, and `approve()` succeeded after every region was resolved. See decision 0006 addendum. A human clearing sitting of those 38 regions within 30 minutes remains owner-timed evidence.

## C018 stroke-only visual Fail (historical)

Owner review on 2026-11-10 failed source fidelity and overlapping artwork for the C018 stroke-only MP4s (sparse rectangles on white). Decision 0014. The owner then reviewed the C021 layer-reveal re-exports on 2026-11-11 and failed them for the same underlying reason (decision 0019), so this Fail has not been superseded. It stays on record and is not erased.
