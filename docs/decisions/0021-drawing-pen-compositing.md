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

## Addendum — The pen travels only between strokes it draws (C046)

Date: 2026-11-13

Card C046: §3 interpolated a lift between neighbouring strokes in the timeline. Since the paced fit (decision 0031 and its addendum) stamps a wiped layer's strokes at the wipe's end and gives some fills zero time, a lift could start from a stroke the pen never drew. In the C040 cut the hand snapped there in one frame on 9 lifts (2 / 4 / 3 in scenes 003–005), 7 of them by more than 150 px. This amends §3.

1. **Pen strokes.** The pen visits only strokes with a positive duration on an object that is not revealed by a wipe, fade or pop (`penStrokes`). Zero-time strokes — a wiped layer's strokes, zero-time fills, near-white fills (C035) and redundant paths (C041) — never set its position.
2. **Travel.** Between two pen strokes the lifted pen travels in a straight line from the end of the last stroke it drew to the start of the next one. Entry travel before the first pen stroke heads to that stroke. After the last pen stroke the pen is off-screen, so finals and end holds are unchanged.
3. **Unchanged.** Draw order is kept as it is; strokes are not re-sorted. A timeline with no zero-time strokes and no non-pen reveals places the pen exactly as before, so its frame hashes do not change. The pen stays hidden during a wipe, fade or pop (decision 0031 §3). Lift length and the 2-frame paced minimum are unchanged.
