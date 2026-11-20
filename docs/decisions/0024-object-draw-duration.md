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

## Addendum — Line-work share and near-white fills (C035)

Date: 2026-11-12

Card C035: fill-sweep scribbles dominate path length, so a pure length share leaves most of an object's window on fills and long mid-draw stalls. Refine §2 only when a duration or scene fit is applied; `drawDurationTicks: null` keeps decision 0005 unchanged.

1. **Length × weight.** Strokes share the object's duration by path length × pass weight (PRD §10.5). Ink and shading keep weight `INK_PASS_WEIGHT` = 1. Fill weight is chosen per object so fill stroke ticks are at most `FILL_TIME_CAP` = 0.25 of that object's stroke drawing ticks; any spare goes to ink. Scene-level packing across objects still shares the window by path length (§3).
2. **Near-white fills cost no time.** A fill area whose every opaque pixel has Rec.601 luminance ≥ `NEAR_WHITE_LUMA_MIN` = 245 and channel spread ≤ `NEAR_WHITE_CHANNEL_SPREAD_MAX` = 10 is near paper white. Those fills only hide lower layers, and decision 0020 §3 already applies that occlusion from the first frame, so sweeping them changes nothing visible. They receive weight 0, zero draw ticks (`endTicks === startTicks`), and are exempt from the one-tick minimum. They are revealed as soon as the pen reaches them. Authored timing and freeze snapshots allow equal start/end for this case only. Classification uses the fill clip on the layer PNG when rasters load; otherwise the stroke's resolved color.
3. **Fill tick pool.** Live fill strokes share a pool of at most `FILL_TIME_CAP` of the object's stroke budget (raised only when one-tick minimums require more). Ink and shading share the remainder by path length.
4. **Unchanged.** Path order, draw order, stacking, fill geometry, the one-tick minimum for strokes that still draw, refusal messages that name that minimum, and preview/export reading the same resolved timeline stay as in §1–§4.

## Addendum — No time for paths that reveal nothing new (C041)

Date: 2026-11-12

Card C041: after C035, scene 003 still stalled for 1.93 s on an ink path that retraced pixels already visible. Refine §2 only when a duration or scene fit is applied; `drawDurationTicks: null` keeps decision 0005 unchanged.

1. **New-pixel measure.** Walk each object's paths in draw order. For each path, count canvas pixels its reveal brush covers (the brush footprint) and how many of those pixels uncover a layer-PNG non-transparent sample for the first time, using the same round brush, fill-sweep clip, and upper-opaque occlusion rules as `renderFrame` (decision 0020). When the layer PNG has no opaque pixels (or rasters are absent), count newly covered canvas pixels under the stroke-only brush widths instead, so exact retraces still register in fixtures.
2. **Zero time below the threshold.** A path with fewer than `NEW_PIXEL_ABS_MAX` = 50 new pixels, or under `NEW_PIXEL_SHARE_MAX` = 0.02 of its brush footprint, receives weight 0, zero draw ticks (`endTicks === startTicks`), and is exempt from the one-tick minimum — the same zero-length handling as near-white fills (C035). Its share of the object's window goes to the remaining strokes by the existing length × pass-weight rule. Near-white fill classification still applies as an independent zero-time source.
3. **Nothing removed.** Path order, draw order, path geometry, stacking, and the path's presence in the approved plan and timeline stay unchanged; only stroke ticks change. The measure runs when a duration or fit is applied, never per rendered frame.
4. **Script.** `scripts/fit-draw-duration.mjs` prints, per object, how many paths received zero time and their total path length.

## Addendum — Paced fit, then hold (C036)

Date: 2026-11-12

Card C036: decision 0024 §3 packs drawing across the whole narration window, so lifts shrink below one frame and tip travel exceeds the C034 pen-speed gate. Add a paced fit beside the compressed pack. `drawDurationTicks: null` keeps decision 0005 unchanged.

Decision [0051](0051-dense-scene-fit-drawing-share.md) amends §2's 65% cap to 80%. The sentences below stay the C036 record.

1. **Pace source.** Drawing and lift travel use tip speed at most `PACE_CEILING_PX_PER_SECOND` = 5,700 px/s (the C034 p50 gate in `docs/pilot/motion-targets.md`). Constants live in `src/scene/timeline.js`.
2. **Drawing band.** Paced fit draws for at least `PACED_DRAWING_SHARE_MIN` = 30% and at most `PACED_DRAWING_SHARE_MAX` = 65% of the window. When the art would finish sooner than 30% at the ceiling, strokes slow down to fill 30%. When the ceiling needs more than 65%, the fit is refused and timing stays unchanged. The refusal names each object, its path length, and the seconds it needs at the ceiling.
3. **Real lifts.** When the next stroke starts more than `PACED_CHAIN_DISTANCE_PX` = 8 px from the previous end, the pen lifts for at least `PACED_MIN_LIFT_FRAMES` = 2 frames and travels in that time at no more than the pace ceiling. Starts within 8 px chain with no lift.
4. **Finished-picture hold.** After the last stroke, the scene duration still reaches the end of the window (plus the scene's end hold), so the finished frame holds until the next cue.
5. **Compressed fit kept.** `fitSceneDrawWindow(..., { mode: 'compressed' })` and `--fit compressed` keep the decision 0024 §3 whole-window pack and produce the same ticks as before this addendum. The default scene fit is paced.
6. **Unchanged.** Path order, draw order, stacking, C035/C041 zero-time rules when a duration or fit is applied, and preview/export reading the same resolved timeline stay as in §1–§4.

## Addendum — Reopen a paced hold that starts mid-frame (C044)

Date: 2026-11-13

A paced fit ends the last stroke between frames and then sets the scene duration to the frame-aligned end of the narration window (§4 above). Reopen was still requiring the gap between that stroke and the duration to be a whole number of frames, so the filled Week 1 project could not be opened after save.

1. **Scene duration stays on a frame.** `timelineFromAuthored` accepts the document when `durationTicks` is a non-negative multiple of one frame and is not earlier than the last stroke. The gap after a mid-frame stroke does not have to be a whole frame.
2. **A duration that is not a whole frame is refused** with `timing.invalid`. Preview and export keep an integer frame count.

## Addendum — One-frame floor for hops of at most 150 px (C048)

Date: 2026-11-13

Card C048 amends §3 of the C036 addendum. A hop of more than 8 px and at most 150 px lifts for its travel time at the pace ceiling, with a 1-frame floor. A move over 150 px still lifts for at least 2 frames. Starts within 8 px still chain. Decision 0031 records the same rule for every paced fit. Objects with `drawDurationTicks: null` stay on the decision 0005 schedule.

## Addendum — Start a drawn object on a narration word (C053)

Date: 2026-11-15

Card C053 brings PRD TL-04 forward from Stage 6 into the pilot, for drawn objects and one narration track. The paced fit was packing every object from the scene start, so a drawn object could not begin when its word is spoken.

1. **Stored anchor.** Schema 6 adds `anchor` on each object cue: `null`, or `{ wordIndex }` into `narration.words`. Schema 5 and older documents migrate with `anchor: null`. The archived schema 5 fixture stays at schema 5 on disk. Wipe, fade, and pop objects cannot take an anchor.
2. **Set an anchor.** `ProjectSession.setObjectAnchor(sceneId, layerId, wordIndex | null)` stores or clears the tie and does not move strokes. `scripts/anchor-object.mjs` sets one anchor from a word index or `text#occurrence`, and `--list-words` prints each word's index, text, and frame. A missing narration word list, an unknown index, a word that starts before the scene cue, or a word past the gap before the next scene cue is refused. The timing stays as it was.
3. **Anchored paced fit.** Objects keep cue order. An anchored object's first stroke starts at that word's `startTicks`. Unanchored objects between two anchors draw in order after the previous object, under the same pace ceiling, lift floors, fill cap, and zero-time rules. A run that would finish before the next anchor slows the way the 30% band slows strokes, up to the scene drawing budget and the gap. Time still left before the anchor is a pause. The fit lists every pause longer than 1.5 s, by the object that follows it. The 30–65% drawing band and the 2 s hold still apply to the scene as a whole.
4. **Refusals.** The fit is refused, and the timing is left unchanged, when the anchored object or the objects before the next anchor cannot finish by that anchor at the pace ceiling (the message names each object, the seconds it needs, and the seconds available); when the word starts before the scene cue or after the scene window; when the anchor would start an object before an earlier object in cue order (the message names both); or when the project has no words.
5. **New words.** Importing word timings clears every anchor and reports which objects lost one. Replacing the narration clears them as well, because the words they named are gone.
6. **No anchors, no change.** A scene with no anchors produces the same authored ticks as the C048 paced fit.

## Addendum — A reveal can take the same anchor (C054)

Date: 2026-11-15

Card C054 amends §1 above. A wipe, fade, or pop object can store an anchor. The paced fit starts that reveal at the word and does not give it a turn in the pen's sequence. Decision 0031 records how the pen composites while the reveal overlaps a stroke or a lift. A scene with no anchors is unchanged.

## Addendum — Objects tied to one word start together (C058)

Date: 2026-11-15

Card C058 implements decision 0041 option 2A for drawn objects. The C053 fit gave each anchored object its own run and refused the scene (`anchor.too-short`) when an earlier run could not finish before the next anchor, even when that anchor was on the same word.

1. **One run per word frame.** Drawn objects that are neighbours in path order and tied to words that start on the same tick share one run. The run starts on that word. The pen draws its objects back to back in path order under the same pace ceiling, lift floors, fill cap, and zero-time rules as any other run. No object in the run has to finish before another object's anchor on the same word.
2. **One pen.** Strokes of different objects never overlap. The first object starts on the word. A later object in the run starts when the pen reaches it, after the earlier objects and the lift between them, so its first stroke can fall after the word. That delay is reported and is what a word-start score compares with the word (C057). The decision does not add a second pen; two pens stay out of scope (decision 0031, C054 addendum).
3. **What stays sequential.** A different word still ends the run: the objects before it must finish by that anchor, or the fit is refused with `anchor.too-short`. Ties that are not neighbours in path order (for example the first and third object on one word, the second on a later word) still fail with `anchor.order`. Unanchored objects at the scene start still have to finish before the first anchor, as before.
4. **Report.** A paced fit of a scene with anchors returns `coStarts`: one entry per word frame that holds two or more anchored objects, drawn or revealed, in path order. Each object lists the scene-relative tick it first appears and its delay after the word.
5. **No schema change.** Anchors and cues are stored as in C053. A scene with no anchors produces the same authored ticks as the C048 paced fit; `fixtures/anchored-fit/no-anchor-timing.json` pins that output.

## Addendum — A later anchored object waits for the pen (C059)

Date: 2026-11-17

Card C059 builds decision 0042 (the pen-busy wait rule, accepted in PR #125) for drawn objects. It replaces what the C058 addendum above said in item 3 (a different word ends the run, and the objects before it must finish by that anchor or the fit is refused with `anchor.too-short`) and the last sentence of the C058 addendum in decision 0031. Decision 0041's 15-frame word gate, the anchors, the scene cues and the scene windows do not move.

1. **Wait for the pen.** When a drawn object's word arrives while the single pen is still drawing earlier objects, anchored or not, the object starts when the pen is free: the end of the earlier object's last stroke plus the lift to this object's first stroke, under the floors in decisions 0024 (C048) and 0031. It never starts before its word. The pen counts as busy until that last stroke ends. A word that arrives after it starts its object on the word, with whatever gap the fit left, exactly as before.
2. **Order and chains.** Objects keep their cue order. A wait pushes every later anchored object later too, and each is reported against its own word. There is no cap on waiting: the scene window, and the 2 s hold when a wipe interval is in play, are the only limits.
3. **Nothing draws faster.** A waited object needs the same pen time at the 5,700 px/s ceiling wherever it starts. A run that is followed by a waiting run is not slowed toward the 30% band, because slower drawing would lengthen that wait; that time goes to later runs as before. The 65% pen-down share is decided by the same minimum as before, since a wait is time with the pen up.
4. **Reveals.** An anchored wipe, fade or pop never waits. It starts on its word whether or not a drawn object is waiting (decision 0031, C054).
5. **Refusals.** `anchor.order` and the word-before-the-scene-cue refusals are unchanged. `anchor.too-short` now means an object that starts on its word and still cannot finish by the end of the scene window. The new refusal `anchor.wait-too-late` is for a start the wait leaves no room to finish: the message names the object, the word, the object holding the pen, how late the object would start, and the limit it hits (the end of the scene window, or the point where the 2 s hold has to begin). The timing is left unchanged.
6. **Report.** A paced fit of a scene with an anchor returns `waits`, in path order, with ticks relative to the scene: `layerId`, `wordIndex`, `word`, `wordStartTicks`, `startTicks` (the object's first stroke), `waitTicks`, `waitSeconds`, `waitFrames` and `heldBy` (the object the pen was on just before). It lists every drawn object that starts after its word: a wait behind an earlier word, and the delay of a later object on the same word (C058), whose `coStarts` entry carries the same number. `scripts/fit-draw-duration.mjs` prints one `Late start:` line for each and marks any wait over the 15-frame word gate. The motion report and the project file do not change, so there is no schema change.
7. **Unchanged.** A scene with no anchors, or whose pen is free at every anchored word, produces the same ticks as before. `fixtures/anchored-fit/free-pen-timing.json` pins seven such cases, generated from `origin/main` before this change.

## Addendum — C060 narrows item 7 of the C059 addendum

Date: 2026-11-17

Item 7 above says a scene with no anchors, or whose pen is free at every anchored word, produces the same ticks as before. That stays true for a scene with no anchors, for the seven pinned cases, and for any anchored scene whose 30% share is above its pen minimum. It no longer holds for an anchored fit with two or more runs whose pen minimum is at or above the 30% band, even when the pen is free at every word: C060 (decision 0043, Variant B) stops counting the lift between two runs as spare time. Fill sweeps in such a scene take no ticks, and a run that used to be slowed by that lift is drawn at the pace limit. Decision 0043's C060 addendum lists every case that moves.
