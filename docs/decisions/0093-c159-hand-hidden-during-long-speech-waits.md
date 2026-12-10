# 0093. Keep the drawing hand offscreen during long speech waits

Status: accepted

Date: 2026-12-10

PRD sections affected: 10.4, AN-01, AN-03

Card: [C159 - Move the drawing hand off canvas during speech waits](https://github.com/GHolmesDesigns/animation-studio/issues/336).

This refines the existing hand visibility and rendering rules in decisions [0021](0021-drawing-pen-compositing.md), [0034](0034-drawing-hand.md), and [0086](0086-studio-draws-with-the-owners-hand.md). It uses the six-frame lift defined by the shared scene timeline to distinguish ordinary lifts from long waits.

## Context

The C158 Studio preview showed the hand at Scene 004 frames 659–662 before drawing starts at frame 663 (decision 0092). The card asks for long speech waits to keep the hand offscreen, while also describing entry during the final six-frame approach. Those statements overlap for these four frames. The owner chose to keep frames 659–662 offscreen.

## Decision

- A gap longer than the existing six-frame lift is a long speech wait when the next stroke belongs to a word-anchored drawing. Before that first stroke, or between word-anchored strokes, the hand stays hidden for the whole wait. Unanchored sequencing gaps keep their current behavior.
- The hand returns when the next stroke starts. This keeps the C158 lead-in frames offscreen and leaves ordinary gaps of six frames or less on their current travel path.
- Preview and export keep using the same shared frame renderer. No stroke timing, saved project data, still image, hand artwork, scale, or motion threshold changes.

## Consequences

- Long speech waits have no visible on-canvas hand approach before the next stroke; this resolves the overlapping Scene 004 criteria in favor of the explicit offscreen frames.
- Ordinary six-frame pen lifts preserve their current hand movement.
- Tests cover initial long waits, inter-stroke waits, short lifts, and final/hold frames.
