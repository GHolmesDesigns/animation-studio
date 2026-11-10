# Pilot baseline manifest

Issue: [C001 - Establish the pilot baseline](https://github.com/GHolmesDesigns/animation-studio/issues/1)

Decision record: [`0001-internal-production-pilot.md`](../decisions/0001-internal-production-pilot.md)

Manifest date: 2026-11-10

## Status rules

| Status | Meaning |
| --- | --- |
| Verified | Observed from the named source or tool. |
| Approved | Confirmed by the production reviewer. |
| Proposed | Ready for reviewer acceptance; it is not yet an approval. |
| Pending | Missing or not yet performed. It cannot count as a pass. |

## Selected explainer

Use a 32.867-second excerpt of **The Spine: Week 1 — The One Path I Never Tested**, source time `00:23.700` through `00:56.567` at 30 fps. The excerpt contains three scenes (`003`, `004`, and `005`) and the recorded narration already mixed into the source video.

Production source root, relative to the G.Holmes Designs OneDrive:

```text
_GHolmes Designs/_Projects/_GHD/2026/03 - October/
01 - The Spine - From Artifact to Platform/Week 1/
```

| Input | Canonical reference | Format | Status | Notes |
| --- | --- | --- | --- | --- |
| Approved cut and recorded narration | `(16x9) Week 1 — The One Path I Never Tested - October 2026_video_1080.mp4` | H.264 MP4, 1920×1080, 30 fps; AAC stereo, 44.1 kHz | Approved | Source duration is 71.867 seconds. SHA-256: `3BC8A06EBD1386A0A7BA825949AD33DE13C0D2CF393833585D5033FDA37DA1FB`. The pilot uses only the range above. |
| Prepared source document | `Animation Cells/1920x1080_The_Spine_Week_01-.psd` | layered PSD, 1920×1080 | Approved | Existing editable production source for the Week 1 scenes. |
| Scene 003 approved still | `Animation Cells/1920x1080_The_Spine_Week_01-003.png` | PNG, 1920×1080 | Approved | Prepared components: `003a.png` through `003d.png`. |
| Scene 004 approved still | `Animation Cells/1920x1080_The_Spine_Week_01-004.png` | PNG, 1920×1080 | Approved | Prepared components: `004a.png` through `004e.png`. |
| Scene 005 approved still | `Animation Cells/1920x1080_The_Spine_Week_01-005.png` | PNG, 1920×1080 | Approved | Prepared components: `005a.png` through `005d.png`. |
| Flattened draw-order challenge | `Animation Cells/1920x1080_The_Spine_Week_01-005a.png` | flattened PNG with transparency, 1920×1001 | Approved | The character, laptop, desk, and overlapping loose cards share one flattened input. Preserve the full scene 005 still as the fidelity reference. |
| Narration handoff | `Narration handoff.wav` | uncompressed PCM, 44.1 kHz, stereo, 16-bit | Supplied; correction pending | SHA-256: `5C80BAB500C9C0123C6FF8E626CD696E78650C25BC414DAFD0B5DE335CA1E450`. Its 32.967-second duration is three frames longer than the approved range and must be corrected to 32.867 seconds. |

The source video is the narration authority for this baseline. A narration WAV has been supplied, but its out-point correction and a reviewer-approved narration transcript are **Pending**. Narration import and word-level cue checks cannot pass until both are complete.

## Expected cue points

Times are source-video timecodes. The pilot-relative frame is calculated from the `00:23.700` in-point at 30 fps.

| Cue | Source time | Pilot frame | Expected visual state | Evidence status |
| --- | --- | ---: | --- | --- |
| In-point / scene 003 | `00:23.700` | 0 | Begin the scene 003 drawing sequence from a clear canvas. | Verified from the approved cut; narration phrase approval pending. |
| Scene 004 begins | `00:36.900` | 396 | Begin the standing character and passing-checks scene. | Verified to the nearest source frame; narration phrase approval pending. |
| Scene 005 begins | `00:46.700` | 690 | Begin the seated character, laptop, and duplicate-card scene. | Verified to the nearest source frame; narration phrase approval pending. |
| Out-point | `00:56.567` | 986 | End after scene 005 and before scene 006 begins. | Verified from the approved cut. |

The production reviewer must record the approved narration phrase for each scene-start cue during the manifest walk-through. Until then, cue-to-word fidelity remains **Pending**.

## Exact revision brief

Apply both changes to a reopened editable copy of the baseline project. Keep the original cut and its frozen inputs available for reproduction.

1. **Visual cue change:** move the start of scene 005 from pilot frame `690` (`00:46.700` source time) to pilot frame `735` (`00:48.200` source time), a delay of 45 frames / 1.5 seconds. Do not move or edit the narration.
2. **Draw-order change:** in the editable stroke proposal derived from `005a.png`, change the relative animation order so the loose foreground cards draw before the laptop outline. In the baseline, the laptop outline draws before those cards. Do not change either object's final stacking, position, scale, or approved final-frame appearance.

The cue and path-group names above are approved for the revision comparison.

## Reviewer and target

| Decision | Value | Status |
| --- | --- | --- |
| Production reviewer | Garnie Holmes, studio principal | Approved |
| Baseline workflow | Existing The Spine artwork-preparation and rendering workflow | Approved as the revision-comparison workflow |
| Improvement target | At least 20% less active revision time, with all required quality rows passing | Approved |
| Render wait | Measured separately and excluded from the active-time improvement calculation | Defined |

## Reusable inputs and tooling

| Capability | Existing input or tool | Reuse status |
| --- | --- | --- |
| Layered artwork preparation | Week 1 PSD plus prepared transparent PNG components | Verified input; import behavior pending implementation |
| Flattened artwork proposal | Scene `005a.png`, with `005.png` as the approved final-frame reference | Verified input; trace proposal pending implementation |
| Existing draw sequence | The approved MP4, scene timecodes, and visible hand-following draw | Verified reference; editable path data not found |
| Media inspection | Shotcut-bundled FFmpeg/FFprobe | Verified locally for duration, streams, dimensions, frame rate, audio format, and cue inspection |
| Narration source | AAC audio embedded in the approved MP4 | Verified; standalone extraction and transcript approval pending |
| Existing-workflow revision timing | Not yet measured; run only when the pilot workflow is ready for the matched comparison | **Pending** |
| Full production timing | No trustworthy historical log exists; do not recreate completed work solely to manufacture one | Deferred to the next real production project |

## Approval and baseline gates

| Gate | Required evidence | Current state |
| --- | --- | --- |
| Manifest walk-through | Reviewer confirms the source root, three stills, embedded narration, cue points, and revision brief. | **Approved** |
| Narration handoff | Corrected 32.867-second WAV and reviewer-approved cue-to-phrase entries. | **Pending** |
| Motion rubric | Reviewer accepts the rubric in `comparison-scorecard.md`. | **Approved** |
| Improvement target | Reviewer accepts 20% less active revision time as the first comparison target. | **Approved** |
| Matched revision comparison | When the pilot workflow is ready, apply the exact revision once in each workflow; record active revision time and render wait separately. Do not recreate the original cut. | **Pending** |
| Prospective production timing | On the next real project, record preparation, timing, cleanup, revision, and render wait as the work naturally occurs. | Deferred; does not block the first revision comparison |

No pending row may be marked as a pass or used to approve the pilot.
