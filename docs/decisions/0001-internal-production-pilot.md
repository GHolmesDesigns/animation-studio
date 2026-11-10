# 0001. Run an internal production pilot before the broader roadmap

Status: accepted

Date: 2026-11-10

PRD sections affected: 5, 10, 15, 16, 19

## Context

The PRD starts with two broad Stage 0 spikes: stroke extraction over a large image set and a minimal render path. The studio first needs evidence that a smaller end-to-end workflow can preserve approved production artwork, support motion correction and narration timing, survive a realistic revision, and reduce hands-on work.

The existing The Spine production provides layered sources, prepared components, flattened line art with meaningful overlaps, recorded narration, and an approved rendered reference. It is a representative internal sample without creating new client artwork.

## Decision

Run Wave 1 as an internal production pilot around the three-scene sample fixed in `docs/pilot/baseline-manifest.md`.

The sequence is:

1. fix the sample, revision brief, rubric, reviewer, and target;
2. open prepared artwork and a proposed trace as the same editable scene model;
3. prove frame-addressable preview and correction of direction and draw order;
4. save and reopen the editable project;
5. align authored scene and object cues to recorded narration;
6. freeze approved render inputs and export one narrated 1080p30 MP4;
7. apply the fixed revision in both workflows and compare quality, active revision time, and render wait.

For this pilot, a limited stroke-correction workflow from AS-11 is evaluated alongside AN-01 instead of waiting for the later full editor. Motion quality, final-frame fidelity, and correction effort are separate gates. Preview and export use one frame source. Render wait is measured separately from hands-on revision time.

The pilot excludes new artwork, AI generation, public billing, a broad asset catalog, a full track editor, customer beta work, 4K and multi-aspect export, competitive testing, and commercial launch estimates.

## Consequences

- The first investment decision uses a real studio cut and revision instead of extrapolating from feature completion.
- The sample is narrower than the PRD's 200-image Stage 0 extraction evaluation. A successful pilot does not satisfy that broader gate.
- Quality can pass while the time target fails, and either result remains visible. Decision 0002 governs the first pilot's revision-time measurement and defers full-production timing to the next real project.
- Any missing source, reviewer approval, narration handoff, cue observation, or matched revision timing remains `Pending` and cannot count as a pass.
- The full PRD remains the requirements baseline. This decision changes the order and scope of the first evidence-gathering milestone only.
