# 0021. Composite one drawing pen in renderFrame

Status: accepted

Date: 2026-11-11

PRD sections affected: 10.4, 10.5, AN-01, AN-03, FR-AN-3; follows decisions 0010, 0015, 0020

## Context

Decision 0019 failed the prepared-art pilot in part because reviewers never saw a pen. Card C024 asks for one project-wide pen sprite in the same `renderFrame` path used by preview and export, with tip tracking, lift travel, and a frozen asset identity so re-exports stay stable after the repository default changes. AN-03's hand set stays out of scope.

## Decision

1. **Asset model.** A pen is a PNG sprite plus tip-anchor, rest position, and fixed lift offset. The repository default is an original placeholder marker under `assets/pen/`, built by `scripts/build-pen-placeholder.mjs`. A production marker slot is recorded in `docs/licenses.md` and supplied by the owner; this card does not ship a second sprite. No asset is copied from any reference product.
2. **Optional last composite.** `renderFrame(..., layerRasters?, pen?)` composites the pen above every layer when `pen` is supplied. Omitting it keeps bytes identical to the pre-pen engine, so stroke-only capture fixtures stay valid.
3. **Tip and lift.** While a stroke is drawing, the tip anchor sits on that stroke's drawn end (AN-01). Between strokes the pen travels in a straight line over the existing pen-lift frames, offset by a fixed lift so it reads off the paper. Before the first stroke it travels in from rest when a pre-start window exists. After the last stroke ends — including the final frame and end holds — the pen is off-screen so finals match the approved still (exit travel is instantaneous until C025 owns a dedicated exit window). Orientation and scale stay fixed — no rotation, damping, or trigonometry.
4. **Freeze pin.** Snapshot schemaVersion 2 adds `pen` (or `null`) and `inputIdentities.penSha256`. Freeze copies the pen PNG into `pen/` and pins its digest with tip/rest/lift. Export loads that pinned file, never the live repository default. Schema 1 snapshots migrate forward with `pen: null`.
5. **Refusal.** A missing file, unsupported PNG, or tip anchor outside the sprite is refused with `pen.missing`, `pen.unsupported`, or `pen.anchor-outside` when opening preview or freezing. The open editable project is left unchanged.
6. **Deferred.** Per-object pens, the AN-03 hand set, rotation, shadows, scribble wobble, and studio pen pickers remain out of scope.

## Consequences

- Preview and export show the same pen from one frame source.
- Changing `assets/pen/placeholder-marker.png` after a freeze does not change that cut's re-export hashes.
- Snapshot schema is now 2; project schema stays at 2.
