# 0007. Correct stroke order one object at a time, on validated values, and keep corrections in the session

Status: accepted

Date: 2026-11-10

PRD sections affected: FR-AS-3, AS-11, AN-05, 10.2 (stroke extraction pipeline), 11 (stroke editor)

## Context

Card C005 asks an animator to repair a drawing sequence and approve the corrected paths after seeing them in motion. C003 gave a frame-addressable preview; C004 gave editable path proposals with review regions and a separate approval step, and left "editing strokes" to this card (decision 0006, item 5). The PRD stroke editor (FR-AS-3) also lists merge, split, pass assignment and per-stroke speed; the card limits this step to reorder, reverse and substitute.

## Decision

1. **An object is a layer.** Stroke order is edited for one selected object at a time (`StrokeEditor.select`). Reordering gives that object's paths a new order *among the slots they already hold* in the scene's draw order, so no other object's paths move. Edits to a path outside the selected object are refused and name the object to select.
2. **Draw order and stacking stay separate.** An edit changes paths and the draw order only. `layers` (bounds, stack index) are carried over as the same value, so an object's position and stacking cannot change; the timeline already paints by stacking first, then pass, then draw order (decision 0005, item 4).
3. **Edits are pure and validated.** `src/scene/stroke-edit.js` takes a frozen scene and returns a new frozen scene or the reasons for refusal. Every accepted scene is checked with `validateManifest`, the schema a handoff is opened with, so an edited scene is one the importer would accept. A refused edit produces no scene, so the editor can only hold the last valid state.
4. **Reverse** reverses a path's points. Its object, pass, colour and place in the draw order do not change. For a closed outline the first point stays and the path runs the other way round.
5. **Substitute** keeps the replaced path's id, object, pass, colour role and draw position, so it previews exactly where the old path did. A replacement is *compatible*, and accepted, only when it is a polyline (straight segments between points); has the same pass and colour role if it states them; has at least two finite points, at most 5000, inside the canvas and inside its object's bounds; and is at least 2 px long. Anything else is refused with a stable `edit.*` code and a message that names what to change and says the existing path was kept. Adding paths, splitting, merging, Bézier handles and freehand drawing remain out of scope, as does raster fallback.
6. **Review flags stay explicit.** Corrections never clear a flag. Resolving a region is still the animator's one-by-one act (`resolveRegion`). Replacing a path that a region touches reopens that region, because what was reviewed was the old shape; reordering and reversing do not. `view()` lists every unresolved region, the paths they touch, and `approval.blockers`.
7. **A refused replacement blocks approval.** The path stays the proposal's, so approving would approve the path the animator was trying to fix. The path is marked, approval is refused (`approve.replacement-refused`), and it is cleared by a successful replacement or by `keepExistingPath`, an explicit choice to accept the proposal's path. The approved plan is built from the corrected scene and carries its `revision`.
8. **The preview follows the edit.** `StrokeEditor` and `ProposalSession` expose `scene` and a stable `lineage`; `new ScenePlayer(editor)` re-times and re-renders after every accepted edit and keeps the playhead (held at the end if the scene got shorter). A session without `lineage`, such as `SceneSession`, resets the playhead for every newly opened scene as before. Approval is not gated on having played the preview; a window can require that, and `revision` gives it something to compare.
9. **Corrections live in the session.** As in decision 0006, an approved plan is held in the session. Writing corrected paths and the approved plan to disk, and the project document that will store them, belong to the cards that introduce the project document. `scripts/edit-strokes.mjs` applies an edit script to a scene or proposal folder, reports the result and writes before-and-after frames; it never writes to the scene folder.

## Consequences

- Stroke edits are plain functions over one scene value, so undo, history and the later project document can store operations without a new model.
- Timing is still derived (decision 0005): reordering or replacing a path changes the start of every stroke after it, because strokes run one at a time. Authored per-stroke timing belongs to the timeline cards.
- A replacement is validated geometrically. Whether it matches the artwork is the animator's judgment from the preview; nothing compares it with the source raster.
- Reopening a region after a replacement can ask the animator to review the same junction twice. That over-asks rather than approving a path nobody has looked at.
- No new dependency, font, asset or music track, so `docs/licenses.md` is unchanged.
