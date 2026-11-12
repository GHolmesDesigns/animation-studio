# Pilot comparison scorecard

Sample: The Spine Week 1, scenes 003–005, time `00:00:23:21`–`00:00:56:17` at 30 fps (`HH:MM:SS:FF`)

Revision: scene 005 starts 45 frames later; foreground-card path group draws before the laptop outline

Reviewer: Garnie Holmes — **Approved**

Target: 20% less active revision time — **Approved**

Evaluation date: 2026-11-12 (C029 owner review: five quality rows Pass on production-contour first and revised cuts, decision 0029; C021 Fail and C018 / C010 history remain below)

Decision records: [`0029-c029-wave2-matched-comparison-pass.md`](../decisions/0029-c029-wave2-matched-comparison-pass.md) · [`0023-c024-owner-pen-review-partial-pass.md`](../decisions/0023-c024-owner-pen-review-partial-pass.md) · [`0022-c024-owner-pen-review-fail.md`](../decisions/0022-c024-owner-pen-review-fail.md) · [`0019-c021-owner-review-fail.md`](../decisions/0019-c021-owner-review-fail.md) · [`0018-c021-visual-review-not-performed.md`](../decisions/0018-c021-visual-review-not-performed.md) · [`0012-pilot-evaluation-recommendation.md`](../decisions/0012-pilot-evaluation-recommendation.md) · [`0014-prepared-art-pilot-result.md`](../decisions/0014-prepared-art-pilot-result.md) · [`0015-layer-raster-reveal-finals.md`](../decisions/0015-layer-raster-reveal-finals.md) · [`0016-matched-revision-visual-pass-timing-pending.md`](../decisions/0016-matched-revision-visual-pass-timing-pending.md) · [`0017-matched-revision-20-percent-pass.md`](../decisions/0017-matched-revision-20-percent-pass.md)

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
| Pilot first-cut MP4 (C029) | Local eval: `Documents/Animation Studio/pilot-eval-c029/out/first-cut.mp4` (studio freeze `projects/c029_wave2_first_cut/renders/studio_mwdff845_2x23/export.mp4`) | **Present** — 1920×1080 H.264 + AAC, 30 fps, 986 frames, 32.866667 s; SHA-256 `BA56AE3F50A4CECA8683FF4E680AB0877C5CFA742A3CFCC4C31488353C78CA45`; freeze snapshot document SHA-256 `F23F5BEEADDDF7B889A09520B0D4B4E35C5CF8D9FFC52C2036473EE2F63BBA37` |
| Pilot revised-cut MP4 (C029) | Local eval: `Documents/Animation Studio/pilot-eval-c029/out/revised-cut.mp4` (project `c029_wave2_revised_cut`, freeze `revised_cut`) | **Present** — 1920×1080 H.264 + AAC, 30 fps, 986 frames, 32.866667 s; SHA-256 `CA7EFC4994D6C0A9F7FA6BA30DB6D4613925549EFF5ABEE5DC8989F54C8142F7`; freeze snapshot document SHA-256 `FD06022195358D44935266506AFB1B694ED07956461927EEDF147AA81E1C55AA` |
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

## Revision active-time log

Run the matched revision only when both workflows are ready. Start each workflow from an editable copy of the approved baseline. Log hands-on minutes only, and pause the active timer during export, encoding, queueing, file transfer, and other unattended waits.

| Work segment | Current workflow active minutes | Pilot workflow active minutes | Notes |
| --- | ---: | ---: | --- |
| Open and recover an editable copy | 0 | 0.001 (77 ms) | Current: included in the single owner sitting. Pilot: copy `c029_wave2_first_cut` → `c029_wave2_revised_cut`, drop `renders/`. No studio UI for revise — session/API (decision 0029). |
| Delay scene 005 by 45 frames | 0 | 0 (11 ms) | Current: included in the 5-minute sitting. Pilot: `setSceneCue(scn_005, 735)` + re-fit 004 / 005 windows. |
| Change the scene 005 draw order | 5 | 0 (21 ms) | Current: owner (Garnie Holmes, 2026-11-11) timed the full existing-workflow C001 edit as **5** hands-on minutes in one sitting. Pilot: revise cards-before-laptop + re-derive object cues + fit. First cut already drew cards before laptop from assemble order; revision re-applied and verified. |
| Review and correct the revised cut | 0 | 0 (0 ms rounded) | Current: included in the 5-minute sitting. Pilot: cue and order checks; no correction loop. |
| **Combined revision active time** | **5** | **0.001** | Current total = 5.0 min (owner sitting). Pilot total ≈ 109 ms on the C029 session run. |

## Render-wait log

| Event | Current workflow wait | Pilot workflow wait | Start / end evidence |
| --- | ---: | ---: | --- |
| Revised preview or render | 0 | 2.273 min | Current: no separate render wait reported with the 5-minute edit sitting. Pilot revised MP4 encode wall-clock (unattended; 136362 ms). |
| Correction rerenders | 0 | 0 | No correction loop in either workflow. |
| **Total render wait** | **0** | **2.273 min** | Report separately; do not add to active time. |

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

## Deferred full-production measurement

Do not rebuild the completed baseline solely to create a historical production-time number. On the next real project, prospectively record artwork preparation, cue timing, motion cleanup, revision, and render wait while the work naturally occurs. That later measurement will evaluate combined production and revision savings; it does not block this matched revision comparison.

## C010 / C019 production-sample record

The 2026-11-10 production-sample attempt on real `005a.png` recorded **812** paths and **421** unresolved regions with approval refused. C019 (2026-11-11) re-ran the same outside-repo file after junction-noise cleanup: **227** paths, **38** unresolved regions (all `t-junction`), propose wall time **414 ms**, and `approve()` succeeded after every region was resolved. See decision 0006 addendum. A human clearing sitting of those 38 regions within 30 minutes remains owner-timed evidence.

## C018 stroke-only visual Fail (historical)

Owner review on 2026-11-10 failed source fidelity and overlapping artwork for the C018 stroke-only MP4s (sparse rectangles on white). Decision 0014. The owner then reviewed the C021 layer-reveal re-exports on 2026-11-11 and failed them for the same underlying reason (decision 0019). C029 supersedes those cuts for the live matched-revision gate only; the Fail history stays on record and is not erased.

## C021 prepared-art Fail (historical)

Owner review 2026-11-11 failed all five visual rows on the C021 MP4s (decision 0019): fixture-scale rectangles then finished PNGs, no pen. Timing on that run stays on record as a measurement of cuts that did not draw the artwork. C029 replaces the live gate with production-contour evidence.
