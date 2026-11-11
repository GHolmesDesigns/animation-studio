# 0024. Fit an object's drawing into a tick duration

Status: accepted

Date: 2026-11-11

PRD sections affected: AN-04; refines decision 0005 §1 and decision 0009 §3

## Context

Decision 0005 derives every stroke at 150 px/s with a 6-frame pen lift, and decision 0009 only shifts those strokes onto object cues. The four real scene 005 layers hold about 57,000 px of path, which is roughly eight minutes at that speed. The narration window from frame 690 to frame 986 is about ten seconds. An animator needs to say how long an object takes to draw, or fit a scene into the gap before the next cue, without a second renderer and without changing projects that never set a duration.

## Decision

1. **Stored duration.** Schema 3 adds `drawDurationTicks` on each object cue: `null`, or a positive integer number of ticks. `null` keeps decision 0005's fixed speed. A set duration is the time from that object's first stroke start to its last stroke end. Schema 2 and the archived schema 1 fixture migrate forward by setting every duration to `null`. Saved stroke ticks are what reopen plays (decision 0008); a later cue, hold, or duration edit rebuilds them.
2. **One object.** Its strokes, in draw order, share the duration in proportion to path length. The natural length of the object is the decision 0005 schedule (each stroke at least one frame, 6-frame lifts). Lifts scale by `durationTicks / naturalTicks`, rounded to a whole number of ticks, and may drop to zero when the window is tight. The ticks that remain go to strokes by largest remainder on path length, each at least one tick. The last stroke ends on the duration. A duration shorter than one tick per stroke is refused. The message states that minimum, and the previous timing stays in place. Stroke starts and ends are integer ticks; they may fall between frames.
3. **Fit a scene.** The window is a tick count. When the caller omits it, the window is the next scene's cue minus this scene's cue minus this scene's hold. No following scene means the caller must pass the window. A window that is zero, negative, or shorter than the sum of the object minimums is refused the same way, naming that sum. Otherwise objects keep the order of their current cues (earlier cue first; a tie follows draw order) and are packed from scene-relative tick 0. Each object's duration is its path-length share of the window, again at least its minimum, and the durations sum to the window, so the last stroke ends on the window's end. Object cue ticks may land between frames when packing leaves a remainder. Holds stay where they are, after the last stroke. If the last stroke ends between frames, the scene duration pads up to the next whole frame so preview and export keep an integer frame count. Scene cue and hold ticks remain frame-aligned.
4. **Unchanged default.** An object with `drawDurationTicks: null` is still the decision 0005 schedule shifted onto its cue. Preview and export both read the authored ticks. Freezing a cut copies those ticks and the durations.
5. **Out of this record.** Scene and project speed multipliers (AN-07), overlapping objects (AN-06), easing, per-stroke durations, and a studio page control are not part of this rule.

## Consequences

- Setting a duration or fitting a scene rewrites that scene's authored stroke ticks and, for a fit, its object cue ticks. Path order is untouched.
- Projects saved before schema 3 open with every duration `null` and the stroke ticks they already had.
- `scripts/fit-draw-duration.mjs` is the command-line entry; the project session exposes the same two operations.
- A dense scene such as production scene 005 (580 paths) can finish inside a short narration window; some strokes then last less than one frame and will not show a mid-draw state when seeking by whole frames.

## Addendum — Sub-frame strokes for narration fit (C025)

Date: 2026-11-11

Owner direction on card C025: allow strokes shorter than one frame so production scene 005 can finish in the 690–986 narration window. The one-frame floor for strokes and lifts is replaced by a one-tick floor for strokes; lifts may be zero. Scene duration still lands on a whole frame by padding when needed.
