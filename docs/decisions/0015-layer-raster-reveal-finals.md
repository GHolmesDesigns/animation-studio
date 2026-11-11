# 0015. Reveal prepared layer rasters when an object's strokes complete

Status: accepted (section 2 superseded by 0020)

Date: 2026-11-11

PRD sections affected: 10.4, 10.5, AN-01, AN-05, CE-01; supersedes decision 0005 §5 for prepared-art finals when rasters are supplied; section 2 superseded by decision 0020

## Context

Decision 0005 draws only authored polylines. Decision 0014 failed the prepared-art pilot on source fidelity: fixture-scale stroke-only finals do not match approved stills. Card C020 asks `renderFrame` to reveal prepared layer rasters so finals can Pass visual review, while keeping one frame source for preview and export and leaving stroke-only mechanics fixtures valid.

## Decision

1. **Optional rasters on the same frame source.** `renderFrame(target, timeline, frame, layerRasters?)` stays the only drawer. When `layerRasters` is omitted or empty, behaviour is unchanged from decision 0005 (stroke-only). When a map of layer PNGs is supplied, completed objects reveal those rasters.
2. **When rasters appear.** A layer is complete when every stroke on that layer has `ticks >= endTicks`. Layers with no strokes are treated as complete immediately. Incomplete layers still paint with the stroke-only path. Progressive path-masked reveal while a stroke is mid-draw is not part of this version.
3. **Stacking.** Completed rasters are alpha-composited in layer stacking order (bottom first). Draw order never changes which layer sits above which (AN-05). Reordering strokes that share the same stacking therefore cannot change the final-frame hash once every layer is complete.
4. **Where rasters load.** `loadLayerRasters(scene)` reads the handoff PNGs from `scene.source.directory`. Project preview and export attach them at render time. They are never stored in authored timing, `project.json`, or freeze documents. Mechanics tests that call `renderFrame` / `ScenePlayer` without `layerRastersFor` keep stroke-only captures valid.
5. **Visual tolerance.** Final-frame checks against an approved reference still use the same family as export decode checks (decision 0011): mean absolute per-channel error ≤ 8 and max per-channel delta ≤ 48.
6. **Studio preview bound.** The local studio may scale preview bitmaps down before PNG encode so a single 1080p-class frame request finishes within 2 seconds under normal load. Play and scrub keep at most one in-flight preview request so abandoned responses do not accumulate as CLOSE_WAIT. Export remains full resolution through `composeExportFrame`.

## Consequences

- Prepared-art re-exports outside the repo can Pass source fidelity against `003.png` / `004.png` / `005.png` once the owner reviews them; the scorecard update stays an owner step.
- Fixture `prepared-scene-captures/` stay stroke-only regressions. Reveal is covered by dedicated tests that pass layer rasters.
- Progressive mask-along-path reveal during drawing, the drawing hand, and schema changes remain out of scope.
