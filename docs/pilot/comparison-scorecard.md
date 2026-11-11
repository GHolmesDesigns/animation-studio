# Pilot comparison scorecard

Sample: The Spine Week 1, scenes 003–005, time `00:00:23:21`–`00:00:56:17` at 30 fps (`HH:MM:SS:FF`)

Revision: scene 005 starts 45 frames later; foreground-card path group draws before the laptop outline

Reviewer: Garnie Holmes — **Approved**

Target: 20% less active revision time — **Approved**

Evaluation date: 2026-11-10 (C018 prepared-art pilot; C010 production-sample Fail remains on record below)

Decision records: [`0012-pilot-evaluation-recommendation.md`](../decisions/0012-pilot-evaluation-recommendation.md) · [`0014-prepared-art-pilot-result.md`](../decisions/0014-prepared-art-pilot-result.md)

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
| Pilot first-cut MP4 | Local eval only: `Documents/Animation Studio/pilot-eval-c018/out/first-cut.mp4` | **Present** — 1920×1080 H.264 + AAC, 30 fps, 986 frames, 32.866667 s; SHA-256 `D8A845D5FC6BD94681BBA66D561791B17EEFD1144F98301999C4451F58D2323D`; freeze snapshot document SHA-256 `9F812CF82BCA3632688399B7A15D5FF70668C6E6A4C4C0BE488B86D64E1C48A5` |
| Pilot revised-cut MP4 | Local eval only: `Documents/Animation Studio/pilot-eval-c018/out/revised-cut.mp4` | **Present** — 1920×1080 H.264 + AAC, 30 fps, 1031 frames, 34.366667 s; SHA-256 `B5861E144A94B6B200C99850C79CD86707593DD935DF87AAED6FE3957E495287` |
| Current-workflow revised cut | — | **Missing** — matched existing-workflow revision not yet run (owner-run) |
| Narration WAV (manifest handoff) | `Narration handoff - 003.wav` under the Week 1 root | **Verified** — SHA-256 `AD9C3FC9F85E8D330DEACC01DB1B4757D95D6C6E8205C1E1BD3AD3B191BB584D` (5,810,850 bytes) |
| Recovered narration excerpt | Local eval only (C010): extract AAC from the approved MP4 | Not used for C018 Pass; handoff restored |
| Scene 003–005 prepared handoffs + authored plans | Local eval: C010 handoffs with C018 fixture-scale stroke plans; scene 005 named groups `Laptop outline` (`lyr_005a`) and `Loose foreground cards` (`lyr_005b`) | Observed — plans outside the repo; synthetic inter-object revision regression in CI |
| Scene 005a path proposal (production sample) | `Animation Cells/1920x1080_The_Spine_Week_01-005a.png` | C019: **38** unresolved regions (was 421); `approve()` ok after resolve; propose 414 ms. Human 30-minute clearing sitting still owner-timed. |
| Synthetic fixture contrast | `fixtures/prepared-scene` + project test for cards-before-laptop revise | Observed — CI regression for object-cue re-derivation after draw-order revise |

## First-cut production time log

Prepared-art pilot authoring (C018). Hands-on minutes exclude unattended waits.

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
| Source fidelity | Final frames preserve the approved composition, character, laptop, paper-card placement, lettering, and yellow accent. | Pending | **Fail** | Owner review (Garnie Holmes, 2026-11-10): first-cut and revised MP4s show only sparse stroke rectangles on white — not the approved stills’ composition. Stroke-only fixture-scale plans (decision 0005) do not match `003.png` / `004.png` / `005.png`. |
| Path direction | Each visible contour draws in a deliberate direction without an obvious backward or mid-contour start. | Pending | **Pass** | Authored polylines; CI + local mid-draw frames show deliberate starts. Does not redeem source fidelity. |
| Path and pass order | Contours, ink, color accents, and shading appear in the approved order; the revision changes only the named scene 005 path groups. | Pending | **Pass** | First cut: laptop outline before cards. Revised: cards before laptop. Other scene cues unchanged. Evidence: `evidence.json` drawOrder + mid-draw hash differ. Mechanical only. |
| Pen lifts | The hand lifts at intentional path boundaries and does not drag across blank space or unrelated contours. | Pending | **Pass** | Engine lift between strokes (decision 0005); fixture-scale paths only. |
| Overlapping artwork | Occluded contours do not draw through the laptop, character, cards, desk, or other foreground objects; final stacking still matches `005.png`. | Pending | **Fail** | Owner review: nothing resembling the laptop, character, cards, or desk is present to judge occlusion; finals do not match `005.png`. Cross-cut last-frame hash match is irrelevant once source fidelity fails. |
| Cue timing | Scene starts match the approved narration cues within one frame at 30 fps. | Pending | **Pass** | First cut cues 0 / 396 / 690. Revised scene 005 at 735; 003 and 004 unchanged. |
| Revision isolation | The 45-frame scene 005 delay and named draw-order change apply; other cues and final stacking remain unchanged. | Pending | **Pass** | Narration track byte-identical (`AD9C3FC9…584D`). Scene 005 last-frame SHA-256 identical across cuts. Mid-draw frames differ. |
| Reopen and recovery | Approved paths, timing, and layering persist after reopen; the original cut remains reproducible. | Pending | **Pass** | Re-export of frozen `first_cut` matched SHA-256 `D8A845D5…323D`. Editable revised project reopened separately. |

## Revision active-time log

Run the matched revision only when both workflows are ready. Start each workflow from an editable copy of the approved baseline. Log hands-on minutes only, and pause the active timer during export, encoding, queueing, file transfer, and other unattended waits.

| Work segment | Current workflow active minutes | Pilot workflow active minutes | Notes |
| --- | ---: | ---: | --- |
| Open and recover an editable copy | Pending | 0.001 (29 ms) | Pilot: copy saved first-cut project, drop `renders/`. Actual timed run. |
| Delay scene 005 by 45 frames | Pending | < 0.001 (0 ms rounded) | Pilot: `setSceneCue(scn_005, 735)`. |
| Change the scene 005 draw order | Pending | < 0.001 (6 ms) | Pilot: revise scene 005 with cards-before-laptop plan; re-derive object cues so the new order wins. |
| Review and correct the revised cut | Pending | < 0.001 (0 ms rounded) | Pilot: cue and stroke-start checks; no correction loop. |
| **Combined revision active time** | **Pending** | **0.001** | Pilot total ≈ 35 ms hands-on on the actual run. Current workflow still owner-run. Does **not** yet count toward the 20% target. |

## Render-wait log

| Event | Current workflow wait | Pilot workflow wait | Start / end evidence |
| --- | ---: | ---: | --- |
| Revised preview or render | Pending | 2.267 min | Pilot revised MP4 encode wall-clock on the development machine (unattended). |
| Correction rerenders | Pending | 0 | No correction loop. |
| **Total render wait** | **Pending** | **2.267 min** | Report separately; do not add to active time. |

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
| Measured improvement | **Pending** — current-workflow revision active time is missing; recalculation from raw entries is impossible |
| Measured change vs target | **Not met / not measurable** — missing matched comparison cannot count as meeting the C001 20% target |
| All required quality rows pass | **No** — source fidelity and overlapping artwork are **Fail** (owner review); current-workflow timing remains **Pending** |
| Reviewer decision | **Fail the prepared-art visual sample; do not claim the 20% target** (see decision 0014) |
| Overall pilot result | **Fail** |

Failed and pending gates stay visible above. None of them count as an overall pass.

## Recommendation (tied to recorded results)

Narration restore, freeze/export, and revision-isolation mechanics still work. The exported cuts fail the approved stills: fixture-scale strokes on white are not a recognizable Week 1 composition. A failed quality gate blocks the matched revision comparison even if timing were filled in.

**Do not start a second full production project yet.**

**Do not spend owner time timing the existing-workflow revision against these cuts** until a prepared-art path can produce finals that pass source fidelity (likely needing layer-raster reveal or denser, still-faithful stroke plans — card separately; out of scope for C018 feature work).

## Deferred full-production measurement

Do not rebuild the completed baseline solely to create a historical production-time number. On the next real project, prospectively record artwork preparation, cue timing, motion cleanup, revision, and render wait while the work naturally occurs. That later measurement will evaluate combined production and revision savings; it does not block this matched revision comparison.

## C010 / C019 production-sample record

The 2026-11-10 production-sample attempt on real `005a.png` recorded **812** paths and **421** unresolved regions with approval refused. C019 (2026-11-11) re-ran the same outside-repo file after junction-noise cleanup: **227** paths, **38** unresolved regions (all `t-junction`), propose wall time **414 ms**, and `approve()` succeeded after every region was resolved. See decision 0006 addendum. A human clearing sitting of those 38 regions within 30 minutes remains owner-timed evidence.
