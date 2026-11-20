# 0050. A layer drawn only in coloured lines is traced by its colour

Status: accepted (the owner chose "Trace coloured lines" and approved card C072 on 2026-11-20)

Date: 2026-11-20

PRD sections affected: 10.2 (stroke extraction pipeline), FR-AS-1; amends decision 0006 §1 and decision 0033

## Context

C070's first Week 1 run stopped at the path proposals for scene 007 (decision [0049](0049-c070-week1-full-production-first-run-stopped.md)). Layer `20-circles` is three yellow outlines. The tracer counts an opaque pixel as ink only when its luminance is 128 or below (`LINE_ART.inkLuminanceMax`). The circles' pixels are at luminance 202–221, so the layer was refused with `input.no-line-art`.

The owner was offered two fixes and chose to trace coloured lines. The other was to skip path tracing for layers that the pen does not draw.

**Measured on the 42 Week 1 layers** (OBS, C070 `run1/handoffs/`). Chroma here is the largest of R, G and B minus the smallest.
- **Colour inside layers with dark ink.** Five layers already hold light coloured marks: the whiteboards of 002, 004, 005 and 006, and 003's screen windows. They have 1,702 to 9,506 pixels each at chroma 32 or more. Today the fill sweeps cover them. Counting colour as ink in every layer would change those layers' proposals, and with them every earlier run that used them.
- **Layers with no colour.** The light pixels (luminance above 128) of the other layers reach chroma 16 at most.
- **`20-circles`.** It has no pixel at luminance 128 or below. All of its 21,314 opaque pixels reach chroma 32, and 21,061 reach 128 or more.

## Decision

This record amends decision 0006 §1 and decision 0033. It edits neither.

1. **Dark ink first, as before.** Every sheet is read with today's rule. A sheet with at least `LINE_ART.minInkPixels` dark ink pixels is analysed exactly as before, coloured marks included, and its proposal is unchanged byte for byte.
2. **A sheet with no dark ink is read again by colour.** A sheet that today's reading would refuse with `input.no-line-art` is read a second time. This time an opaque pixel is also ink when its chroma is at least 64 (`LINE_ART.colourInkChromaMin`, inclusive).
   - Everything after the reading is unchanged: the ink-share, mid-tone and solid checks (0006, 0033), the cleanup, thinning, review regions and draw order.
   - A coloured solid fill, or a coloured sheet with heavy mid-tone, is still `input.not-line-art`.
3. **Why 64.** It is four times the largest chroma seen in light pixels without colour (16), and half the chroma (128) that 98.8% of the circles' pixels reach. Light paper, grey and cream stay paper.
4. **Refusals.** A sheet with neither dark nor strongly coloured strokes is still `input.no-line-art`, and its message now says so: "no dark or strongly coloured strokes". The `input.not-line-art` message adds that coloured strokes on a sheet with no dark ink are supported. No code changes.
5. **Recorded in the proposal.** A sheet read by colour gets `"inkReading": "colour"`, both in the analysis and in its path `proposal.json`. A sheet read as dark ink has no such field, so its files keep their bytes. The ink colour role is the strokes' average colour, as for dark ink (`#FBE10A` for the circles). The sandbox checks the worker's answer: `inkReading` is either absent or `"colour"`.
6. **The picture is unchanged.** The reveal still shows the layer's own PNG through the pen's mask, so the circles stay yellow. Fill sweeps, assembly, the fit, rendering and the motion report are unchanged.

## Consequences

- **Week 1's `20-circles` proposes** 3 closed paths, one per circle, with no review region. The other 41 Week 1 layers give byte-identical proposal folders on `main` and with this change (`pilot-eval-c072/compare-layers.mjs`). C070 can run again.
- **A known limit, not changed here.** The circles' strokes are about 7.5 px wide, wider than the default 6 px reveal brush. So their fill sweeps leave 9.05% of the layer's pixels not drawn, and those pixels appear when the layer completes, as decision 0020 describes.
  - That is the highest share of the 42 Week 1 layers, but not the only one over the 1% ceiling of C023. 13 layers already are, among them `007/30-title-words` at 5.39% and `003/04-torso` at 5.07%.
  - The produce command does not gate on that share, and the final frame is unaffected.
  - A wider reveal brush for thick strokes would be its own card.
- **Coloured marks in a layer that also has dark ink stay with the fill sweeps.** Tracing them would change proposals that pass today, and needs its own decision.
- No new dependency; `docs/licenses.md` is unchanged.
