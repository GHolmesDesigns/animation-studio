# 0063. Reveal a drawn layer's finished contours at one line weight

Status: accepted

Date: 2026-11-23

PRD sections affected: 10.2, 10.5, AN-01, AN-05

Cites decision [0020](0020-brush-mask-reveal.md). It does not edit 0020, and it does not edit decision 0033.

## Context

Decision 0020 reveals a layer PNG under a round brush while its strokes are still drawing. The default brush is 6 px. A contour wider than that brush shows only its centre until the layer finishes, which reads as a thin skeleton. Solid and coloured areas the brush never reaches are uncovered by proposed fill sweeps: a horizontal back-and-forth at `FILL_SWEEP_SPACING_PX` = 8, painted with a 12 px brush. On a drawn layer that scribble reads as a construction pass, and the line weight is not the weight in the PNG.

Bulb & Board asked for finished contours at a consistent line weight (decision 0062). The production plan has no line-weight field. The weight is already in the layer PNG.

## Decision

1. **One width, along the contour.** While a drawn layer is incomplete, `renderFrame` reveals its PNG under one brush diameter for that layer, swept along ink and shading only. The diameter is the stored reveal brush, widened to the measured width of the finished contour when that contour is thicker, and still capped at 64 px. The measurement uses the layer PNG and the contour paths. It is not a field on the production plan, in authored timing, or in `project.json`.
2. **Solids still finish with the layer.** Fill-pass polylines stay in the proposal, and `layerNotDrawnShare` still counts them, including the 1% ceiling in decision 0020. They are not a pen route, and they are not painted while the layer is incomplete. Pixels the contour brush never reaches, including a solid or coloured area, appear when the layer completes and the whole PNG is shown.
3. **Wipe, fade and pop are unchanged.** Those modes still paint from the layer PNG. This record adds no contour pass to them.
4. **Proposals stay.** No proposal fixture is rewritten. `fixtures/numbered-layers/plans/lyr_001_02-torso/handoff.json` has no fill pass and keeps its bytes. `fixtures/fill-sweep/` is unchanged; the mid-draw render test no longer expects the scribble to be visible.

## Consequences

- A mid-draw frame of a contour-and-fill layer shows the contour at one measured width. The solid stays paper until the layer finishes, with no horizontal band at the fill-sweep spacing.
- The completed frame is still that layer's PNG.
- A stroke thinner than the stored brush is unchanged: the brush already covered it, and the picture is the PNG's own width.
- Stroke-only rendering, with no layer rasters, is unchanged.
