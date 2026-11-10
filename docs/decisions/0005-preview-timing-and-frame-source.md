# 0005. Derive scene timing in the engine and use one frame source for preview and export

Status: accepted

Date: 2026-11-10

PRD sections affected: 9.3, 10.4, 10.5, FR-AN-2, FR-AN-6, AN-01, AN-05, TL-01

## Context

Card C003 asks an animator to play, pause and scrub a prepared scene, and asks for one frame-addressable drawing and timing implementation that the export card can call later. The repository has no stroke playback code to reuse: C002 produced a validated scene (paths, draw order, stacking, color roles) and nothing that draws it.

The handoff (decision 0003) carries no timing. The PRD (10.5) says clip durations distribute across strokes by length, time is stored in integer ticks at 600 per second, and compositing runs objects by z-order with fills, then shading, then ink. The pilot timebase is 30 fps, so a frame is 20 ticks.

## Decision

1. **Timing is derived, not authored, in this version.** `resolveTimeline(scene)` gives every stroke an integer `startTicks` and `endTicks`. Strokes run one at a time in the scene's draw order at a constant 150 px/s, each rounded to a whole number of frames (at least one). The pen lifts for 6 frames (0.2 s) between strokes. The first stroke starts at tick 0 and the scene ends when the last stroke ends. The constants live in `src/scene/timeline.js`; changing one changes every preview and export, so changes need a decision record. Authored timing (per-object start, duration, easing) belongs to the timeline cards and will replace this derivation; the handoff schema is unchanged.
2. **Frames.** A frame is an integer from 0 to `durationFrames`, inclusive; frame N shows the state at tick N × 20. Frame `durationFrames` is the finished drawing. Time is never held as floating-point seconds. The playback clock advances in whole ticks.
3. **One frame source.** `renderFrame(target, timeline, frame)` is a pure function of its inputs: no clock, no randomness, only exactly rounded arithmetic (`+ - * /` and `sqrt`), no `Math.hypot` or trigonometry. Preview calls it today and export will call the same function. The player (`ScenePlayer`) only chooses the frame; stepping, seeking and playing therefore cannot disagree. This is the engine contract in AGENTS.md (`resolveTimeline`, `renderFrame`); `mixPlan` is audio and stays out of scope.
4. **Compositing.** Strokes paint in layer stacking order, bottom first; inside a layer, fills, then shading, then ink; strokes sharing a layer and pass paint in draw order, so the one drawn later is on top. Draw order never changes which layer sits above which (AN-05).
5. **What a frame shows.** Each path is revealed along its authored polyline up to the arc length the pen has reached, as an anti-aliased round-capped stroke in the path's color role, on a white page. Stroke diameter is 5 px for fill, 3 px for shading and 2 px for ink. Region fills, scribble motion, mask reveal of the layer rasters, the drawing hand, easing and every other effect are not part of this version. The layer images are not drawn by the preview yet.
6. **Frame samples.** `fixtures/prepared-scene-captures/` holds PNG captures of five named frames of the prepared fixture and `frame-samples.json`. Tests compare forward-stepped and directly sought renders with those files byte for byte, and check that each named frame is what its name says (start, during a stroke, at a pen lift, stacking, scene end). `scripts/build-frame-captures.mjs` regenerates them and must only be run after the owner agrees a change to how frames look. The captures are produced by pure arithmetic, so they do not depend on the platform; CI pins Node through `.nvmrc`.
7. **Stack.** Plain ES modules with JSDoc types, as in 0003. The TypeScript port decided there still applies and now also covers these modules.

## Consequences

- Preview and the later export card share `src/scene/timeline.js` and `src/scene/render-frame.js`; export must not add its own drawing code.
- The derived pen speed and lift are a pilot default, not a validated look. The owner should confirm the five sample frames before export parity is built on them (PRD acceptance: last stroke ends at the clip duration ± 1 frame needs authored clip durations, which arrive with the timeline cards).
- No window or interface exists in the repository yet. `ScenePlayer` is the transport logic and `scripts/preview-scene.mjs` prints timing and writes any frame as a PNG; a UI binds to `ScenePlayer.view()`, `render()`, `play()`, `pause()`, `step()`, `seek()` and `advance()`.
- No new dependency, font, asset or music track, so `docs/licenses.md` is unchanged. The captures are renders of the original synthetic fixture.
