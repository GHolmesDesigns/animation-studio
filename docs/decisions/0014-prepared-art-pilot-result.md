# 0014. Prepared-art pilot: mechanics work; visual fidelity Fail; 20% target not met

Status: accepted

Date: 2026-11-10

PRD sections affected: 15, 16, AS-05, AS-11, AN-01

## Context

Card C018 runs the narrower prepared-art pilot recommended by decision 0012: restore the narration handoff, author fixture-scale stroke plans on prepared scenes 003–005 (with named laptop-outline and loose-foreground-cards groups on scene 005), freeze and export a first cut and a revised cut, apply the exact revision brief, and score against the C001 20% active-revision-time target.

On 2026-11-10 the pilot workflow completed those cuts outside the repository. The narration handoff `Narration handoff - 003.wav` was restored under the Week 1 root and re-verified at SHA-256 `AD9C3FC9…584D`. First-cut and revised-cut MP4s are 1920×1080 H.264 + AAC at 30 fps. The revised cut moves scene 005 to pilot frame 735, draws cards before the laptop outline, keeps the narration track byte-identical, and matches the first cut’s scene 005 final-frame hash. Re-exporting the first-cut snapshot reproduces the original MP4 hash. A committed synthetic regression covers the object-cue re-derivation required after an inter-object draw-order revise.

Owner review of the exported MP4s against the approved stills failed source fidelity and overlapping artwork: the cuts show only sparse stroke rectangles on white, not the Week 1 composition. The stroke-only renderer (decision 0005) plus fixture-scale authored paths do not satisfy the C018 acceptance that final frames match `003.png` / `004.png` / `005.png`. The existing-workflow matched timing was not run; it is not useful against a visually failed pilot cut.

## Decision

1. **Overall prepared-art pilot result is Fail** on required visual quality. Source fidelity and overlapping artwork are Fail on the scorecard and stay visible. They do not count as a pass.
2. **Automated revision mechanics remain documented as working** (narration restore, freeze/export, cue move, draw-order change, narration identity, cross-cut final-frame hash, first-cut re-export). Those rows do not override the visual Fail.
3. **Do not claim the C001 20% active-revision-time target.** A failed quality gate blocks the matched comparison; missing current-workflow timing is left Pending and is not rounded into a Pass.
4. **Do not start a second full production project** on this evidence. Do not time the existing-workflow revision against these cuts until a later card can produce prepared-art finals that pass source fidelity (for example layer-raster reveal in `renderFrame`, or denser still-faithful stroke plans). Path-extraction retest on real flattened art stays separate per decision 0012.

## Consequences

- Wave 1 records both a reproducible prepared-art encode path and an honest visual Fail.
- Closing the revision-time gate requires a visually acceptable prepared-art cut first, then the matched existing-workflow timing pass.
- C018 does not add preview/export engine features; that work needs its own card if chosen.
