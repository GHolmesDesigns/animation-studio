# 0101. Export follows the project's frame size, and so do the hand's rest and reach

Status: accepted (the owner filed C169 as issue 357 in milestone 20 on 2026-12-14)

Date: 2026-12-14

PRD sections affected: 4.A (Formats), 6.2 (FR-CE-1), AN-03

Cites [0010](0010-freeze-render-snapshot.md), [0011](0011-narrated-mp4-export.md), [0034](0034-drawing-hand.md), [0086](0086-studio-draws-with-the-owners-hand.md) and [0100](0100-wave20-frame-sizes-and-sound.md). It does not edit any of them.

## Context

Decision 0100 gave each project one of five frame sizes. Export was still fixed at 1920×1080, and so were the hand's rest point and reach rule.

## Decision

1. **The export is the size of the project.** A freeze takes the width and height from the project. Frame rate, codecs and tick rate do not change. The snapshot schema stays 3: only the sizes it accepts change, and a snapshot frozen earlier carries its own size and rest point, so it exports as it did.
2. **The hand rests outside the project's frame.** The tip rests 64 px past the bottom-right corner. At 16:9 that is the point it already used.
3. **The hand keeps its size in pixels.** The render scale stays 1/2. The height rule of 0034 (45–65% median) judges the hand's size, so it stays measured against 1080p at every frame size.
4. **The reach rule follows the project.** With the tip at the top-left corner, the arm must reach the bottom or right edge of the project's frame.
5. **A short arm stops the export, not the preview.** This amends 0086 point 5 for this one rule. The export is refused before anything is written, and Deliver shows the reason and the distance needed. The studio preview still draws the owner's hand, so a project whose size the current art cannot reach can still be composed. The placeholder is never substituted. Every other intake refusal still stops previews too.

## Consequences

- The production hand exports 16:9, 5:4 and 1:1. It is refused for 4:5 (2,158 px right of the tip or 2,698 px below it) and 9:16 (2,158 px right or 3,838 px below) until the owner supplies longer art.
- 16:9 frames are unchanged.
- The motion report does not grade by size here; that is C170.
