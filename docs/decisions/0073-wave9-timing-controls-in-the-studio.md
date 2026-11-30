# 0073. Wave 9 builds timing controls in the local studio

Status: proposed

Date: 2026-11-30

PRD sections affected: TL-01, TL-02, AN-04, FR-AU-1; cites decisions [0009](0009-narration-cues-and-holds.md), [0024](0024-object-draw-duration.md), [0041](0041-c056-wave4-sync-conflict-policy.md) and [0072](0072-c099-cut-accepted-timing-controls-later.md). It does not edit any of them.

## Context

Decision 0072 accepted C099's Brightwell cut for this stage and deferred timing controls to a later phase. Scene and object cues, holds, draw durations and word anchors already exist on `ProjectSession` and in CLI scripts. The local studio page only lists, previews and exports projects. Decision 0009 left waveform UI and studio cue editing out of scope; this wave opens a first, bounded studio surface for those edits.

## Decision

1. **Wave 9 is timing controls in the studio.** An animator revises scene cues, scene holds, object cues, draw durations and word anchors on a saved project in the local studio, and uses a first timeline with tracks, playhead and frame snap. Edits go through the existing `ProjectSession` mutations and persist on save.
2. **Not a full pro timeline.** No multi-track audio waveform, music, zoom beyond one useful default, overlapping-object editor, or PRD Stage 6 timeline completeness. Reveal-mode UI, fit-from-studio and produce changes are out of this wave.
3. **Produce and Brightwell stay as Wave 8 left them.** No re-export is required to start Wave 9. Decisions 0070, 0071 and 0072 stand.

## Consequences

- Cards C101–C104 implement the API, scene editors, object editors and the first timeline, in that sequence (C102 and C103 may run in parallel after C101).
- Later phases can deepen the timeline without rewriting cue storage.

## Not verified

- Whether Bulb & Board would accept the C099 cut.
- Closing the Wave 8 milestone.
