# 0022. Owner review fails the C024 pen check on prepared-art pilot cuts

Status: accepted

Date: 2026-11-11

PRD sections affected: 10.4, AN-01, FR-AN-3; follows decisions 0019 and 0021

## Context

Card C024 shipped a visible pen in `renderFrame` (decision 0021). Local and CI gates passed. The owner (Garnie Holmes) then reviewed a studio export of `prepared_art_first_cut` (freeze `studio_mwci4kwr_1naz`, 2026-11-11) for whether the pen reads correctly on real scene 005 artwork.

The reviewer reported **Fail**: the cut still draws boxes, not the scene. Scene 005 in that project still carries four fixture-scale polylines (laptop screen/base, card front/back), not production contours. The pen follows those boxes. This is the same motion problem recorded in decision 0019; C024 added a pen on top of it and did not replace the stroke plans.

## Decision

1. **C024 owner visual evidence is `Fail`.** The pen is not accepted on this cut because the artwork is still fixture boxes, not real scene 005 contours.
2. **Decision 0021 stays accepted for the engine.** Tip tracking, lift travel, freeze pinning, and “no pen → unchanged hashes” remain in force. The Fail is on the reviewable cut’s stroke plans, not a revert of the pen compositor.
3. **Do not re-score the pilot visual rows as Pass from this export.** Source fidelity and pen-lift rows stay Fail until a cut draws approved production paths with the pen.
4. **Next cut for pen review** must use approved real-art stroke plans for scene 005 (and the matching layer rasters), then re-export with the pen (placeholder or production sprite) for a fresh owner watch.

## Consequences

- C024’s automated acceptance criteria remain green; owner-run evidence is Fail and is recorded here.
- Work that only improves the pen sprite or freeze pin will not clear this Fail.
- Clearing it needs a project whose paths are the production contours (C019/C022 lineage), not the C018/C021 fixture rectangles.
