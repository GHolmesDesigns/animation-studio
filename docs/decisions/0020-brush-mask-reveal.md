# 0020. Reveal layer PNGs through a swept brush while strokes draw

Status: accepted

Date: 2026-11-11

PRD sections affected: 10.2, 10.5, AN-01, AN-05; supersedes decision 0015 §2

## Context

Decision 0015 reveals a layer PNG only after every stroke on that layer finishes. Incomplete layers still paint thin placeholder strokes. Decision 0019 failed the prepared-art pilot because reviewers saw those placeholders and then a finished still, not the production artwork drawing on. Card C022 asks for a mask reveal along the pen's route while a layer is mid-draw, with occlusion that holds before upper layers are drawn.

## Decision

1. **Mask reveal while drawing.** When layer rasters are supplied to `renderFrame`, a layer whose strokes are not all finished shows its PNG only where a round brush has travelled along the drawn portion of that layer's paths at that frame. Completed layers still show the whole PNG. Layers with no strokes stay complete immediately. Line weight and color of revealed artwork stay baked into the PNG; the brush is a coverage mask only.
2. **Brush diameter.** The brush diameter is an integer number of canvas pixels. The engine default is `DEFAULT_REVEAL_BRUSH_DIAMETER_PX` = 6, chosen to cover the measured ~4.6 px ink width on scene 005 (decision 0006 addendum) so the full line weight is uncovered, not only its centre. An optional per-layer `revealBrushDiameterPx` in the prepared-scene handoff overrides the default at load time and is stored on the runtime `LayerRaster` only — never in authored timing, `project.json`, or freeze documents.
3. **Occlusion against the final still.** At every frame, a lower layer's revealed pixels are omitted wherever an upper layer is fully opaque (`alpha === 255`) in that layer's PNG, whether or not the upper layer has been drawn yet. A pixel may differ from the paper background only where the fully composited final frame also differs from it.
4. **Stroke-only path unchanged.** With no layer rasters, `renderFrame` stays byte-identical to decision 0005 / 0015's stroke-only behaviour. Fixture `prepared-scene-captures/` remain stroke-only regressions.
5. **Not-drawn share.** The engine reports, per layer, the share of that layer's non-transparent pixels that a full brush sweep along every path never reaches (those pixels appear only at completion). `scripts/preview-scene.mjs` prints the figure. Lowering it is a later card.
6. **Determinism and bound.** Reveal uses only `+`, `-`, `*`, `/` and `sqrt`. The studio preview's 2-second bound per frame request (decision 0015 §6) still applies.

## Consequences

- Mid-draw frames show production artwork along approved paths instead of placeholder ink.
- Solid fills the brush cannot reach still pop in at layer completion until a later card densifies coverage.
- Decision 0015 remains the record for optional rasters, stacking, load site, visual tolerance, and the studio preview bound; only its incomplete-layer stroke-only rule is superseded here.
