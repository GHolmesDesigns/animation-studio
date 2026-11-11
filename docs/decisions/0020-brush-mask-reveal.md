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
5. **Not-drawn share.** The engine reports, per layer, the share of that layer's non-transparent pixels that a full brush sweep along every path never reaches (those pixels appear only at completion). `scripts/preview-scene.mjs` prints the figure. Fill sweeps (addendum below) are the way that share is brought down.
6. **Determinism and bound.** Reveal uses only `+`, `-`, `*`, `/` and `sqrt`. The studio preview's 2-second bound per frame request (decision 0015 §6) still applies.

## Consequences

- Mid-draw frames show production artwork along approved paths instead of placeholder ink.
- Solid fills the brush cannot reach still pop in at layer completion until fill sweeps densify coverage (addendum).
- Decision 0015 remains the record for optional rasters, stacking, load site, visual tolerance, and the studio preview bound; only its incomplete-layer stroke-only rule is superseded here.

## Addendum — Fill sweeps for uncovered solid and colored areas (C023)

Date: 2026-11-11

Card C023 asks for proposed `fill`-pass scribble paths that uncover the solid and colored regions an ink brush never reaches, without baking those regions in as automatic approvals.

1. **Uncovered areas.** For one layer PNG and its ink paths, connected components of non-transparent pixels the ink reveal brush never reaches are collected. Components smaller than `FILL_SWEEP_MIN_AREA_PX` = 16 are dropped so anti-aliased fringes do not become sweeps.
2. **One scribble per area.** Each kept area gets one proposed polyline with `pass: "fill"`: a fixed-angle horizontal back-and-forth at `FILL_SWEEP_SPACING_PX` = 8, revealed with `FILL_SWEEP_BRUSH_DIAMETER_PX` = 12 so consecutive rows overlap and the whole area is uncovered.
3. **Clip to the area.** While a fill path is mid-draw, PNG pixels are revealed under its brush only inside that path's uncovered connected component. A wide fill brush cannot uncover neighbouring line work or another fill area early.
4. **Proposals only.** Sweeps are written as proposed paths (`approved: false`) and go through the same review/approval session as ink paths. Nothing is auto-approved. Existing stroke tools can reorder, reverse, or replace them.
5. **Default draw order.** On the analysed layer, fill sweeps are appended after that layer's ink paths so outlines draw first; paint order still composites fills under ink (PRD §10.5). The order stays editable.
6. **Not-drawn threshold.** After sweeps are added, the not-drawn share must be at most **1%** of the layer's non-transparent pixels (`FILL_SWEEP_NOT_DRAWN_THRESHOLD` = 0.01). The card proposed this figure; there was no confirming comment on issue #48 before the build, so the proposed value is the agreed threshold (same practice as decision 0006's region-count addendum).
7. **Empty and sandboxed.** A layer with nothing uncovered yields no sweep paths and leaves the existing proposal unchanged. Analysis of the untrusted PNG runs in the same sandboxed worker pattern as decision 0006 (size, memory, time, and output limits), reusing those refusal codes.
8. **Evidence input.** `fixtures/fill-sweep/` is original synthetic art (outline, solid dark blob, yellow accent), regenerated by `scripts/build-fill-sweep-fixture.mjs`. Production artwork is not committed.
