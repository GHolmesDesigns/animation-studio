# 0096. Draw the parts of a letter the brush never reaches

Status: accepted

Date: 2026-12-13

PRD sections affected: 10.2, 10.5, AN-01, AN-05

Card: [C163 - Reveal every part of a letter while it is drawn](https://github.com/GHolmesDesigns/animation-studio/issues/343).

This amends decision [0063](0063-reveal-finished-contours-at-one-line-weight.md) §2 for marks and line ends. It does not edit [0020](0020-brush-mask-reveal.md), 0063 or [0067](0067-finish-a-dense-scene-at-layer-completion.md), and it does not change the brush of 0063 §1 or its width.

## Context

A drawn layer's PNG is revealed under a brush that travels along contour paths. The C161 rerun (decision [0094](0094-c161-flagship-explainer-studio-rerun.md)) showed parts of letters staying blank until the layer finished, then appearing all at once. Its frame numbers were reproduced on a copy of the project.

The cause is not the brush width. Those parts have no path under them. The line-art proposer prunes short strokes as spurs or specks, so a "+", a "K", a colon, a "y" or a ray of a bulb can have no contour path at all, and some line ends run past their path. No brush width along the existing paths reaches them without also uncovering unrelated art early.

## Decision

1. **A part the brush never reaches appears while the layer draws.** A part is a connected area of art that the full brush, along every contour path of the layer, leaves blank, and that is no thicker than the layer's line.
2. **Each part belongs to one contour stroke.** A part that borders brushed art belongs to a stroke that reaches it. A mark the brush misses altogether belongs to a stroke about as near as the nearest one (within half the line weight). Where several qualify, the one drawn latest wins, so a mark between an early line and a later one does not show ahead of the pen.
3. **Each pixel appears as that stroke passes it.** Its moment is when the pen is nearest to it on that stroke, never later than the last frame before the layer's final stroke ends. It is shown from the layer PNG, under the same flip, scale and occlusion rules as brushed art.
4. **Solids are unchanged.** An area thicker than the line is a fill, not part of a line. It still appears when the layer completes, as 0063 §2 says.
5. **Left-off contours are unchanged.** A contour that decision 0067 leaves off the pen still counts as brushed here, so it still appears at completion.

Preview and export share `renderFrame`, so both change together. The rule reads only the layer PNG, the stroke plan and the timeline. Nothing is added to the production plan, the project document or the handoff.

## Consequences

- Completed frames are unchanged: a finished layer is still its PNG.
- Mid-draw frames change wherever a layer has art without a path. Stroke timing, order, pen travel and hand position do not change, so the pen does not visit such a part; the part appears as the pen passes the neighbouring line.
- A missed mark between two letters can appear a moment late, while the following letter is drawn.
- Thin coloured strokes that have no path now appear while the layer draws. 0063 §2 had left every unreached pixel to completion.
- Still appearing at completion: solids and dots wider than the line, and a layer whose strokes last less than one frame.
- The first frame that uses a layer does this work once per loaded layer.
