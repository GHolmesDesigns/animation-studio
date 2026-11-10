# Pilot comparison scorecard

Sample: The Spine Week 1, scenes 003–005, source `00:00:23:21`–`00:00:56:17` at 30 fps (`HH:MM:SS:FF`)

Revision: scene 005 starts 45 frames later; foreground-card path group draws before the laptop outline

Reviewer: Garnie Holmes — **Approved**

Target: 20% less active revision time — **Approved**

## Scoring rules

Use `Pass`, `Fail`, or `Pending` for every evidence row.

- `Pass` requires the reviewer named above and a reference to an output, time entry, or observation.
- `Fail` records the visible deviation or unacceptable behavior and any correction minutes.
- `Pending` means the input, observation, or approval is missing. It contributes no pass and keeps the overall result `Pending`.
- The current workflow and pilot workflow are scored independently on the exact approved revision. The completed MP4 is the quality baseline and is not recreated solely for timing. The pilot passes only if every required quality row passes and the agreed revision-time target is met.

## Motion and fidelity rubric

| Required check | Pass condition | Current workflow | Pilot workflow | Evidence / correction notes |
| --- | --- | --- | --- | --- |
| Source fidelity | Final frames preserve the approved composition, character, laptop, paper-card placement, lettering, and yellow accent. | Pending | Pending | Record output reference and deviations. |
| Path direction | Each visible contour draws in a deliberate direction without an obvious backward or mid-contour start. | Pending | Pending | Name the object/path and timestamp for each correction. |
| Path and pass order | Contours, ink, color accents, and shading appear in the approved order; the revision changes only the named scene 005 path groups. | Pending | Pending | Verify baseline and revised orders separately. |
| Pen lifts | The hand lifts at intentional path boundaries and does not drag across blank space or unrelated contours. | Pending | Pending | Record timestamp and affected path for each bad lift. |
| Overlapping artwork | Occluded contours do not draw through the laptop, character, cards, desk, or other foreground objects; final stacking still matches `005.png`. | Pending | Pending | Inspect scene 005 while drawing and at the final frame. |
| Cue timing | Scene starts match the approved narration cues within one frame at 30 fps. | Pending | Pending | Cue-to-phrase approval is required first. |
| Revision isolation | The 45-frame scene 005 delay and named draw-order change apply; other cues and final stacking remain unchanged. | Pending | Pending | Compare the frozen baseline and revised output. |
| Reopen and recovery | Approved paths, timing, and layering persist after reopen; the original cut remains reproducible. | Pending | Pending | Record project and frozen-snapshot references. |

## Revision active-time log

Run the matched revision only when both workflows are ready. Start each workflow from an editable copy of the approved baseline. Log hands-on minutes only, and pause the active timer during export, encoding, queueing, file transfer, and other unattended waits.

| Work segment | Current workflow active minutes | Pilot workflow active minutes | Notes |
| --- | ---: | ---: | --- |
| Open and recover an editable copy | Pending | Pending | Confirm the approved paths, timing, and layering are available before editing. |
| Delay scene 005 by 45 frames | Pending | Pending | Leave narration unchanged. |
| Change the scene 005 draw order | Pending | Pending | Draw loose foreground cards before the laptop outline without changing final stacking. |
| Review and correct the revised cut | Pending | Pending | Include cue, direction/order, pen-lift, overlap, and fidelity corrections. |
| **Combined revision active time** | **Pending** | **Pending** | Sum the four rows; do not include render wait. |

## Render-wait log

| Event | Current workflow wait | Pilot workflow wait | Start / end evidence |
| --- | ---: | ---: | --- |
| Revised preview or render | Pending | Pending | Record wall-clock start and completion. |
| Correction rerenders | Pending | Pending | Sum any additional unattended waits caused by revision corrections. |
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
| Measured improvement | Pending |
| All required quality rows pass | Pending |
| Reviewer decision | Pending |
| Overall pilot result | **Pending** |

The overall result cannot be changed to `Pass` while any required quality row, timing value, target agreement, or reviewer decision is pending.

## Deferred full-production measurement

Do not rebuild the completed baseline solely to create a historical production-time number. On the next real project, prospectively record artwork preparation, cue timing, motion cleanup, revision, and render wait while the work naturally occurs. That later measurement will evaluate combined production and revision savings; it does not block this first matched revision comparison.
