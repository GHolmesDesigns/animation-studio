# 0060. Skip path tracing for layers the plan already reveals without the pen

Status: accepted

Date: 2026-11-23

PRD sections affected: 10.2 (stroke extraction pipeline); refines produce (C065)

Cites decisions [0031](0031-object-reveal-without-pen.md) and [0050](0050-trace-a-layer-drawn-only-in-coloured-lines.md). It does not change 0050's colour-ink rule.

## Context

Decision 0050 fixed C070's yellow circles by tracing coloured stroke art. The other option offered then — skip path tracing for layers the pen does not draw — was left unchosen.

C087's Brightwell produce stopped at `paths` on solid colour and logo layers (`input.no-line-art` / `input.not-line-art`). The card allows the owner to change a reveal in the plan, but `produce.mjs` ran `proposePaths` on every handoff layer before any reveal was applied, so a plan wipe could not clear the refusal.

## Decision

1. **Skip at path time.** When a production plan sets a layer's `reveal` to `wipe`, `fade` or `pop`, produce does not run `proposePaths` or fill sweeps for that layer. Mode `draw` and a missing reveal are unchanged: those layers are traced exactly as today, including decision 0050's colour re-read.
2. **The layer stays in the picture.** It remains in the handoff and the assembled scene. Assemble may receive no plans for that layer (it is unplanned). The final still and occlusion rules are unchanged (decision 0031).
3. **Reveal without strokes.** `setObjectReveal` and cue application allow wipe, fade and pop on a pathless layer. `renderFrame` already paints those modes from the layer PNG. Draw mode still needs strokes.
4. **Audit.** The produce run log's `paths` step lists each skipped layer and its reveal mode as `skippedPathTracing`.
5. **Unchanged.** Density-wipe proposal (decision 0058) still runs after a too-dense fit, not at path time. Tracer thresholds and refusal messages are unchanged. Decision 0050 is not rewritten.

## Consequences

- Brightwell (and any later project with solid fills or logos) can pin a plan wipe on layers the pen will not draw and continue past `paths`.
- C087 can resume once those layers are wiped in the plan.
- Week 1 layers that are still drawn keep byte-identical proposal folders when another layer is plan-wiped.
