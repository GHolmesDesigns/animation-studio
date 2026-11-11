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

Use a 32-second, 26-frame excerpt (`00:00:32:26`) of **The Spine: Week 1 — The One Path I Never Tested**, source time `00:00:23:21` through `00:00:56:17` at 30 fps. Timecodes use Premiere's `HH:MM:SS:FF` format. The excerpt contains three scenes (`003`, `004`, and `005`) and the recorded narration already mixed into the source video.

Production source root, relative to the G.Holmes Designs OneDrive:

```text
_GHolmes Designs/_Projects/_GHD/2026/03 - October/
01 - The Spine - From Artifact to Platform/Week 1/
```

| Input | Canonical reference | Format | Status | Notes |
| --- | --- | --- | --- | --- |
| Approved cut and recorded narration | `(16x9) Week 1 — The One Path I Never Tested - October 2026_video_1080.mp4` | H.264 MP4, 1920×1080, 30 fps; AAC stereo, 44.1 kHz | Approved | Source duration is `00:01:11:26`. SHA-256: `3BC8A06EBD1386A0A7BA825949AD33DE13C0D2CF393833585D5033FDA37DA1FB`. The pilot uses only the range above. |
| Prepared source document | `Animation Cells/1920x1080_The_Spine_Week_01-.psd` | layered PSD, 1920×1080 | Approved | Existing editable production source for the Week 1 scenes. |
| Scene 003 approved still | `Animation Cells/1920x1080_The_Spine_Week_01-003.png` | PNG, 1920×1080 | Approved | Prepared components: `003a.png` through `003d.png`. |
| Scene 004 approved still | `Animation Cells/1920x1080_The_Spine_Week_01-004.png` | PNG, 1920×1080 | Approved | Prepared components: `004a.png` through `004e.png`. |
| Scene 005 approved still | `Animation Cells/1920x1080_The_Spine_Week_01-005.png` | PNG, 1920×1080 | Approved | Prepared components: `005a.png` through `005d.png`. |
| Flattened draw-order challenge | `Animation Cells/1920x1080_The_Spine_Week_01-005a.png` | flattened PNG with transparency, 1913×969 | Approved | Observed on disk as 1913×969 (SHA-256 `DF0CAE9DC2F50D21517227D1F9D6FF5394B2A18B9ADAB80EB70B9E7765F87761`); earlier 1920×1001 note was wrong. The character, laptop, desk, and overlapping loose cards share one flattened input. Preserve the full scene 005 still as the fidelity reference. |
| Narration handoff | `Narration handoff - 003.wav` | uncompressed PCM, 44.1 kHz, stereo, 16-bit | Verified | Restored under the Week 1 root during C018. SHA-256 `AD9C3FC9F85E8D330DEACC01DB1B4757D95D6C6E8205C1E1BD3AD3B191BB584D` (5,810,850 bytes; PCM 16-bit, 44.1 kHz stereo, 32.866667 s). `Narration handoff.wav` and `Narration handoff - 002.wav` do not match and are not used. |

The source video remains the narration authority for this baseline. The corrected narration WAV matches the approved excerpt duration and format, and the production reviewer approved the three cue references below on 2026-11-10.

## Expected cue points

Times are source-video timecodes in Premiere's `HH:MM:SS:FF` format. The pilot-relative frame is calculated from the `00:00:23:21` in-point at 30 fps.

| Cue | Source time | Pilot frame | Narration phrase | Expected visual state | Evidence status |
| --- | --- | ---: | --- | --- | --- |
| In-point / scene 003 | `00:00:23:21` | 0 | “The work outgrew the tools, tasks” | Begin the scene 003 drawing sequence from a clear canvas. | Approved by the production reviewer. |
| Scene 004 begins | `00:00:36:27` | 396 | “So, I built my way out. Two tools…” | Begin the standing character and passing-checks scene. | Approved by the production reviewer. |
| Scene 005 begins | `00:00:46:21` | 690 | “Both of them actually worked. The problem was” | Begin the seated character, laptop, and duplicate-card scene. | Approved by the production reviewer. |
| Out-point | `00:00:56:17` | 986 | — | End after scene 005 and before scene 006 begins. | Verified from the approved cut. |

The approved references identify the audible phrase around each scene-start cue. They do not imply that the first word begins exactly on the cue frame: frame `396` lands within “built,” and frame `690` lands within “them.”

## Exact revision brief

Apply both changes to a reopened editable copy of the baseline project. Keep the original cut and its frozen inputs available for reproduction.

1. **Visual cue change:** move the start of scene 005 from pilot frame `690` (`00:00:46:21` source time) to pilot frame `735` (`00:00:48:06` source time), a delay of 45 frames / 1.5 seconds. Do not move or edit the narration.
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
| Layered artwork preparation | Week 1 PSD plus prepared transparent PNG components | Verified; C010 prepared scenes 003–005 with stacking intact and empty paths |
| Flattened artwork proposal | Scene `005a.png`, with `005.png` as the approved final-frame reference | Verified input; C019 proposal is **38** unresolved regions (down from C010’s 812 paths / 421 regions); see decision 0006 addendum |
| Existing draw sequence | The approved MP4, scene timecodes, and visible hand-following draw | Verified reference; editable path data not found |
| Media inspection | System-installed FFmpeg/FFprobe 9.0.2 | Verified locally for duration, streams, dimensions, frame rate, audio format, and cue inspection |
| Narration source | AAC audio embedded in the approved MP4 plus corrected `Narration handoff - 003.wav` | Cue references approved; handoff WAV restored and re-verified at C018 |
| Existing-workflow revision timing | Owner (Garnie Holmes, 2026-11-11): C001 brief in the current workflow = **5** active minutes (one sitting); render wait **0** | **Verified** |
| Full production timing | No trustworthy historical log exists; do not recreate completed work solely to manufacture one | Deferred to the next real production project |

## Approval and baseline gates

| Gate | Required evidence | Current state |
| --- | --- | --- |
| Manifest walk-through | Reviewer confirms the source root, three stills, embedded narration, cue points, and revision brief. | **Approved** |
| Narration handoff | Corrected `00:00:32:26` WAV and reviewer-approved cue-to-phrase entries. | **Verified** — WAV restored under the Week 1 root at C018; cue-to-phrase approvals stand. |
| Motion rubric | Reviewer accepts the rubric in `comparison-scorecard.md`. | **Approved** |
| Improvement target | Reviewer accepts 20% less active revision time as the first comparison target. | **Approved** |
| Matched revision comparison | When the pilot workflow is ready, apply the exact revision once in each workflow; record active revision time and render wait separately. Do not recreate the original cut. | **Fail** — timing measured at **99.98%** ≥ 20%, but the owner review on 2026-11-11 failed the five visual rows on the C021 renders; see `comparison-scorecard.md` and decision 0019. |
| Production-sample path proposal | Real `005a` proposal must be approvable after a production-acceptable review. | **Pass (technical)** — C019: 38 regions (≤ 40), `approve()` succeeds after each is resolved; propose **414 ms**. Human clearing sitting still owner-timed against the 30-minute target. |
| Prospective production timing | On the next real project, record preparation, timing, cleanup, revision, and render wait as the work naturally occurs. | Deferred; does not replace the matched revision comparison |
| Next trial shape | Document whether to run a second project, targeted retest, or narrower prepared-art pilot. | **Decided** — no second full production project yet (decisions 0017, 0019); the matched revision result is Fail on the C021 renders. C024 pen on a production-contour review cut is owner **Partial pass** pending a finished export (decision 0023). Prospective full-production timing on the next real project. |

No pending or failed row may be marked as a pass or used to approve the pilot.
