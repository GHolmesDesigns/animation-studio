# 0079. Wave 15 adds scale, rotate, flip and fade to layers in Compose

Status: proposed

Date: 2026-12-03

PRD sections affected: FR-CE-2, CE-03 (scale and rotate; not multi-select), CE-05 (flip), AS-09, 8.4 (nudge and stacking shortcuts); cites [0076](0076-wave12-compose-writes.md), [0078](0078-wave14-undo-every-studio-edit.md), and [0063](0063-consistent-contour-weight.md). It does not edit them or the PRD.

## Context

Wave 12 lets Compose select and translate a layer (decision 0076). Wave 14 makes every studio write undoable (decision 0078), so a transform edit can be undone from the start. FR-CE-2 still needs opacity, flip, scale and rotation on layers, with an Arrange inspector, canvas handles, and the keyboard nudges and stacking shortcuts in PRD 8.4. Decision 0063 keeps finished contours at one line weight for an untransformed layer; a transformed layer must keep that weight following the art.

The Wave 15 milestone already exists on GitHub as "Wave 15 - Scale, rotate, flip and fade layers in Compose" (milestone 15). Its description names this decision. It holds C136–C141 (issues #273–#278). This record links that milestone; it does not create a second one.

## Decision

1. **How a transform is stored.** Opacity, flip, scale and rotation live on the layer in the scene handoff. Rotation is kept both as degrees, for editing, and as a 2×2 matrix computed when it is edited, so `renderFrame` keeps its rule of using only + − × ÷ and √ — no trigonometry in the renderer. Schema moves are forward migrations with archived-fixture tests.
2. **How a transformed layer draws.** The pen reveals the layer in its own pixels, and the result is then placed with the transform, so line weight follows the art. Decision 0063 is unchanged for an untransformed layer.
3. **What Compose gains in this wave.** An Arrange inspector for position, size, angle, opacity and flip; canvas handles for scale and rotate; and the keyboard nudges and stacking (bring forward / send backward) and scene-change shortcuts in PRD 8.4. Selection and move reuse the Wave 12 / C120 pointer path; this wave does not invent a second pointer stack. Translate stays as Wave 12 left it.
4. **What stays out of Wave 15.** Multi-select, group, align, distribute, snap, skew, and per-format layouts. Text objects (FR-CE-4) and safe-area overlays (FR-CE-7) stay out.

## Consequences

- Milestone 15, "Wave 15 - Scale, rotate, flip and fade layers in Compose", is the milestone for this decision. It already lists C136–C141.
- C136 records this scope. C137 stores and draws opacity and flip (handoff schema 4→5). C138 stores and draws scale and rotation (handoff schema 5→6). C139 puts those fields in the Compose Arrange inspector. C140 adds canvas scale and rotate handles on the still. C141 adds keyboard nudge, restack and scene change. Dependency order: C137 after C136; C138 after C137; C139 after C137 and C138; C140 after C138; C141 after C136 (and can run beside C137–C140).

## Not verified

- Whether Bulb & Board would accept the C099 cut.
