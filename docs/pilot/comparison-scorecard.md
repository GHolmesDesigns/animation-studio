# Pilot comparison scorecard

Sample: The Spine Week 1, scenes 003–005, time `00:00:23:21`–`00:00:56:17` at 30 fps (`HH:MM:SS:FF`)

Revision: scene 005 starts 45 frames later; foreground-card path group draws before the laptop outline

Reviewer: Garnie Holmes — **Approved**

Target: 20% less active revision time — **Approved**

Evaluation date: 2026-11-10 (C010)

Decision record: [`0012-pilot-evaluation-recommendation.md`](../decisions/0012-pilot-evaluation-recommendation.md)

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
| Pilot first-cut MP4 | — | **Missing** — no approved stroke plan; freeze/export never ran |
| Pilot revised-cut MP4 | — | **Missing** — revision brief not applied in the pilot workflow |
| Current-workflow revised cut | — | **Missing** — matched existing-workflow revision not run |
| Narration WAV (manifest handoff) | `Narration handoff - 003.wav` | **Missing on disk** — original SHA-256 `AD9C3FC9F85E8D330DEACC01DB1B4757D95D6C6E8205C1E1BD3AD3B191BB584D` not found under the Week 1 root |
| Recovered narration excerpt | Local eval only: extract AAC from the approved MP4 for the excerpt (`pcm_s16le`, 44.1 kHz, stereo, 32.866689 s; SHA-256 `C967C31086B0D62B186120EC6A98B515EA6991F040B7682719A4585CF62A405E`) | Recovered for evaluation; not a substitute for the approved handoff file in a Pass |
| Scene 003–005 prepared handoffs | Local eval: `prepare-handoff` on the Week 1 PSD + `Animation Cells` | Observed — layers and stacking imported; paths empty until proposal |
| Scene 005a path proposal | `Animation Cells/1920x1080_The_Spine_Week_01-005a.png` (1913×969; SHA-256 `DF0CAE9DC2F50D21517227D1F9D6FF5394B2A18B9ADAB80EB70B9E7765F87761`) | Observed — **812** paths, **707** review-required, **421** regions (401 t-junction, 20 crossing); `approve()` refused with `approve.unresolved-review` |
| Synthetic fixture contrast | `fixtures/flattened-line-art/source.png` | Observed — **6** paths, **3** review-required, **2** regions |

## First-cut production time log

Recorded while attempting the selected explainer on 2026-11-10. Hands-on minutes exclude unattended waits. Machine wall-clock is noted where the step was automated.

| Work segment | Pilot active minutes | Notes |
| --- | ---: | --- |
| Artwork preparation (PSD → scene handoffs 003–005) | < 1 | Automated `prepare-handoff` completed in 0.55 s wall-clock for all three scenes. Layers placed; paths still empty. |
| Path proposal (005a flattened line art) | < 1 | Automated `propose-paths` completed in 0.40 s wall-clock. Output is not reviewable at production scale (421 unresolved regions). |
| Path cleanup / region resolution | **Blocked** | No regions resolved. Approval refused while any region is unresolved. Correction time cannot be finished or scored as complete. |
| Cue timing against narration | Pending | Blocked: no approved stroke plans for scenes 003–005. |
| Motion cleanup after timing | Pending | Blocked: no playable first cut. |
| **Combined first-cut active time** | **Incomplete** | Preparation ran; cleanup and timing did not complete. Does not count as a Pass. |

## Motion and fidelity rubric

| Required check | Pass condition | Current workflow | Pilot workflow | Evidence / correction notes |
| --- | --- | --- | --- | --- |
| Source fidelity | Final frames preserve the approved composition, character, laptop, paper-card placement, lettering, and yellow accent. | Pending | Pending | No pilot first-cut or revised output exists to compare to `003.png` / `004.png` / `005.png`. |
| Path direction | Each visible contour draws in a deliberate direction without an obvious backward or mid-contour start. | Pending | **Fail** | Real `005a` proposal leaves 707 of 812 paths review-required. Approval is refused (`approve.unresolved-review` on every unresolved region). Unresolved drawing issues remain visible. |
| Path and pass order | Contours, ink, color accents, and shading appear in the approved order; the revision changes only the named scene 005 path groups. | Pending | **Fail** | No approved plan; laptop-vs-cards draw-order revision cannot be applied on an approved editable proposal. Reading-order proposal is not an approved order. |
| Pen lifts | The hand lifts at intentional path boundaries and does not drag across blank space or unrelated contours. | Pending | Pending | No reviewed stroke plan or rendered pass to inspect. |
| Overlapping artwork | Occluded contours do not draw through the laptop, character, cards, desk, or other foreground objects; final stacking still matches `005.png`. | Pending | **Fail** | 421 junction/crossing regions on `005a` mark occlusions and shared contours as unresolved. Silent merge is refused by design (decision 0006). |
| Cue timing | Scene starts match the approved narration cues within one frame at 30 fps. | Pending | Pending | Cue frames remain approved in the baseline manifest; pilot project cues were never authored because freeze/export never ran. |
| Revision isolation | The 45-frame scene 005 delay and named draw-order change apply; other cues and final stacking remain unchanged. | Pending | Pending | Matched revision not performed in either workflow. Missing comparison stays visible. |
| Reopen and recovery | Approved paths, timing, and layering persist after reopen; the original cut remains reproducible. | Pending | Pending | Prepared handoffs reopen; no approved pilot project or frozen snapshot for the production sample. Fixture round-trip coverage in CI does not substitute for this row. |

## Revision active-time log

Run the matched revision only when both workflows are ready. Start each workflow from an editable copy of the approved baseline. Log hands-on minutes only, and pause the active timer during export, encoding, queueing, file transfer, and other unattended waits.

| Work segment | Current workflow active minutes | Pilot workflow active minutes | Notes |
| --- | ---: | ---: | --- |
| Open and recover an editable copy | Pending | Pending | Pilot never reached an approved editable baseline of scenes 003–005. |
| Delay scene 005 by 45 frames | Pending | Pending | Not started. |
| Change the scene 005 draw order | Pending | Pending | Not started; requires named path groups on an approved plan. |
| Review and correct the revised cut | Pending | Pending | Not started. |
| **Combined revision active time** | **Pending** | **Pending** | Missing comparison. Does not count toward the 20% target. |

## Render-wait log

| Event | Current workflow wait | Pilot workflow wait | Start / end evidence |
| --- | ---: | ---: | --- |
| Revised preview or render | Pending | Pending | No revised export attempted. |
| Correction rerenders | Pending | Pending | No correction loop. |
| **Total render wait** | **Pending** | **Pending** | Report separately; do not add to active time. |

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
| Measured improvement | **Pending** — both revision active-time totals are missing; recalculation from raw entries is impossible |
| Measured change vs target | **Not met / not measurable** — missing comparison cannot count as meeting the C001 20% target |
| All required quality rows pass | **No** — pilot path direction, path/pass order, and overlapping artwork are **Fail**; several other rows remain **Pending** |
| Reviewer decision | **Fail the full production-sample pilot for a second trial; recommend a narrower prepared-art pilot first** (see decision 0012) |
| Overall pilot result | **Fail** |

Failed and pending gates stay visible above. None of them count as an overall pass.

## Recommendation (tied to recorded results)

Because the production-sample first cut could not be approved (812-path / 421-region proposal on real `005a`, empty paths on prepared 003–005 handoffs until that review lands), the matched revision comparison never ran, and the 20% active-time target cannot be claimed.

**Do not start a second full production project yet.**

**Next step:** a narrower pilot that uses prepared, authored stroke plans at fixture scale (or equivalently reviewed path groups) to finish freeze, export, the exact revision brief, and the active-time comparison. Run a targeted retest of path extraction on real flattened art only after the proposal review load is reduced to a production-acceptable number of regions.

## Deferred full-production measurement

Do not rebuild the completed baseline solely to create a historical production-time number. On the next real project, prospectively record artwork preparation, cue timing, motion cleanup, revision, and render wait while the work naturally occurs. That later measurement will evaluate combined production and revision savings; it does not block this first matched revision comparison — and that comparison itself remains incomplete here.
