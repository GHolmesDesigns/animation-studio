# 0014. Prepared-art pilot: revision mechanics Pass; matched 20% timing still Pending owner run

Status: accepted

Date: 2026-11-10

PRD sections affected: 15, 16, AS-05, AS-11, AN-01

## Context

Card C018 runs the narrower prepared-art pilot recommended by decision 0012: restore the narration handoff, author fixture-scale stroke plans on prepared scenes 003–005 (with named laptop-outline and loose-foreground-cards groups on scene 005), freeze and export a first cut and a revised cut, apply the exact revision brief, and score against the C001 20% active-revision-time target.

On 2026-11-10 the pilot workflow completed those cuts outside the repository. The narration handoff `Narration handoff - 003.wav` was restored under the Week 1 root and re-verified at SHA-256 `AD9C3FC9…584D`. First-cut and revised-cut MP4s are 1920×1080 H.264 + AAC at 30 fps. The revised cut moves scene 005 to pilot frame 735, draws cards before the laptop outline, keeps the narration track byte-identical, and matches the first cut’s scene 005 final-frame hash. Re-exporting the first-cut snapshot reproduces the original MP4 hash. A committed synthetic regression covers the object-cue re-derivation required after an inter-object draw-order revise.

The existing The Spine workflow revision (same two changes, timed by the production reviewer) has not been run. Without that side’s active minutes the improvement percentage cannot be computed, and the 20% target cannot be claimed.

## Decision

1. **Pilot-workflow revision mechanics for the prepared-art sample are Pass** for the automated evidence rows (narration restore, freeze/export, cue move, draw-order change, narration identity, final-frame identity, first-cut re-export reproducibility). Failed or pending human-eye rows stay visible on `docs/pilot/comparison-scorecard.md` and do not count as a pass.
2. **Matched active-revision-time comparison remains Pending.** Record the pilot-side active minutes and render wait from the actual run. Leave current-workflow revision minutes Pending until Garnie Holmes applies the same brief once in the existing workflow and logs hands-on time.
3. **Do not claim the C001 20% target** until both active-time totals exist and every required quality row passes. Do not round a missing comparison into a Pass.
4. **Do not start a second full production project** on this incomplete timing result. Decision 0012’s path-extraction retest stays separate.

## Consequences

- Wave 1 has a reproducible prepared-art first cut and revised cut for further review.
- The scorecard carries honest Pending rows for owner-run timing and visual fidelity against the approved stills (stroke-only preview per decision 0005).
- Closing the 20% gate needs only the existing-workflow timing pass plus owner visual checks—not another full production sample.
