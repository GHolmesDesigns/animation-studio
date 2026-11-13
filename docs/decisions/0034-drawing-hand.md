# 0034. Draw with one hand holding the marker

Status: accepted

Date: 2026-11-13

PRD sections affected: 10.4, 16.3, AN-01, AN-03, FR-AN-3; amends decision 0021

## Context

Decision 0021 composites one placeholder pen, 16×32 px, about 3% of a 1080p frame. The approved cut shows a hand and arm filling about half the frame for most of the drawing. The owner delivered a right hand holding a marker on 2026-11-12: three RGBA PNGs on one 2400×2400 canvas (`hand-right-marker-arm.png`, `-tip.png`, `-shadow.png`) and a layered PSD. An ad hoc check on the PNGs passed (issue 79). This record makes that check part of the tool. The hand set, per-object hands, rotation, and uploads stay out of scope (the rest of AN-03).

## Decision

This record amends decision 0021. It does not edit 0021.

1. **Asset.** A hand is either a PSD whose layers are named `hand` (or `arm`), `tip`, and optionally `shadow`, or three PNGs on one shared canvas named `<id>-arm.png`, `<id>-tip.png`, and optionally `<id>-shadow.png`. Names may also end in `-arm`, `-hand`, `-tip`, or `-shadow`, which is how the delivered PSD is labeled. The tip layer is a single red dot and is not drawn. Its centroid is the marker tip. The shadow, when present, is composited under the hand. The angle stays fixed.

2. **Scale.** Masters are delivered at 2× the 1080p size, so a hand renders at scale 1/2. The repository placeholder stays scale 1 and keeps the previous blit, so its frames do not change. Rest is just outside the bottom-right of the 1920×1080 frame, and the lift is the existing 12 px. Before the first stroke the tip travels in from that rest. Between strokes it uses the existing lift. After the last stroke it is off the frame, including end holds.

3. **Intake.** A hand is refused, and the open project is left unchanged, unless all of these hold:
   - exactly one red dot, and nothing else opaque, on the tip layer;
   - a transparent background (clear corners, and at least half the canvas clear);
   - no opaque near-white pixel (channels ≥ 245, alpha ≥ 128) touching a clear pixel outside a 48 px marker zone;
   - at scale 1/2, some opaque pixel reaches the bottom or right edge of a 1920×1080 frame when the tip is at the top-left corner (which is the position that also covers every other tip position);
   - the median visible height, with the tip placed on every row of that frame, is 45–65% of the frame height.

4. **Where it lives.** The repository default stays `assets/pen/placeholder-marker.png`. The production hand stays outside the repository. Preview and freeze take its path. Freeze copies the hand image and the shadow into the snapshot.

5. **Freeze pin.** Snapshot schemaVersion 3 adds `pen.scale`, `pen.shadowFile`, and `pen.shadowSha256`. The hand image, the shadow, the scale, and the tip anchor are the pin. Schema 2 pens migrate with scale 1 and no shadow, and those frames export the same bytes. Schema 1 still migrates through schema 2 (pen null) and then schema 3.

6. **Synthetic fixture.** `scripts/build-hand-fixture.mjs` writes an original generated hand. Tests use that generator. Production artwork is not committed.

## Consequences

- Preview and export draw the same hand from `renderFrame`.
- Changing the source hand after a freeze does not change that cut.
- The placeholder pen's frame hashes stay as they were.
- Snapshot schema is now 3. The project document schema is unchanged.
- The owner's PNG trio passes intake: tip at (358, 190), 21 red pixels, arm 2209 px below the tip (2158 required), shadow alpha 87, no opaque white fringe, median height 56.9% of the frame. The owner's ad hoc note of 59% and 0.62% fringe used an unrecorded sampling; both sit inside the same pass. The delivered PSD is not accepted: its tip layer is the earlier nib, and the red dot is on a layer named Registration. The PNG trio is the production file.
- The motion report on scenes 003–005 stays an owner run. This repository has no saved Week 1 project to export.
