# 0031. Reveal background objects without the pen

Status: accepted

Date: 2026-11-12

PRD sections affected: AN-02 (subset), AN-04, FR-AN-1; refines decision 0020 §3 and decision 0024 C036

## Context

C029 scenes hold 161,000–226,000 px of path in windows of about 10 seconds. At the C036 pace ceiling the pen cannot draw all of it within 65% of a window. Dense background art needs a fast wipe, fade, or pop so the pen can stay on the character line work, while the final still and occlusion rules stay unchanged.

## Decision

1. **Reveal on the object cue.** Schema 4 adds `reveal` on each object cue: `{ mode, direction, durationTicks }`. Modes are `draw` (default, current pen behaviour), `wipe`, `fade`, and `pop`. Wipe requires `direction` of `left-to-right`, `right-to-left`, `top-down`, or `bottom-up`; other modes store `direction: null`. `durationTicks` is a positive multiple of one frame.
2. **Default duration.** The default reveal duration is `DEFAULT_REVEAL_DURATION_FRAMES` = 15 frames (0.5 s at 30 fps, 300 ticks). Migrated schema 3 / 2 / 1 projects set every object to `draw` with that default duration stored but unused while mode is `draw`.
3. **No pen during non-pen reveals.** While a wipe, fade, or pop span is active, `renderFrame` does not composite the pen (or hand, after C039). The pen returns for the next drawn object through the existing lift travel.
4. **Occlusion holds.** Decision 0020 §3 still applies: a lower layer's pixels stay hidden wherever an upper layer is fully opaque in the final still. The final frame hash is identical whether an object draws or reveals.
5. **Paced fit.** The paced minimum is each draw object's ink and shading at the pace ceiling, with real lifts between those contours. A fill-sweep stroke adds neither travel nor a lift. Near-white fills and redundant paths stay zero-time. C035's 25% fill cap applies only to spare time after that minimum and never raises the minimum that refuses the fit. Wipe objects in one paced fit share a single interval of the longest wipe. That interval is not part of the pen's 65% minimum. Pen-down time stays within 65% of the window, and pen-down time plus that interval still leaves at least 2 s of hold. One wipe alone still lasts its own duration. Fade and pop keep their own durations, in sequence. Reveal→draw gaps use at least `PACED_MIN_LIFT_TICKS`. The pen stays off during a wipe.
6. **Determinism.** Wipe fronts and fade coverage use integer or fixed-rational math (`floor` / `ceil` of `width|height * elapsed / duration`, `elapsed / duration` for fade). No wall-clock time.
7. **Interfaces.** `ProjectSession.setObjectReveal` and `scripts/set-object-reveal.mjs` set modes. Freeze snapshots carry the reveal settings. Preview and export read the same timeline `reveals` list.

## Consequences

- Projects move to schemaVersion 4; older documents open through a forward migration.
- Operators choose which objects reveal; C040 will set backgrounds on scenes 003–005.
- Slide, scale, exits, easing, and a studio page control stay out of scope.

## Addendum — Ink-only minimum and one shared wipe (C043)

Date: 2026-11-13

Card C043: fill dabs were scheduled as pen travel, and each background wipe took its own turn, so scenes 003–005 refused a paced fit even though the ink alone fit the 65% budget. This amends §5.

1. **Ink minimum.** In the paced fit, the minimum that can refuse the scene is contour travel (ink and shading) at the pace ceiling plus the real lifts between contours. A fill sweep adds neither travel nor a lift. C035's fill cap spends only spare time after that minimum, and it is still at most 25% of the object's stroke drawing time. When there is no spare time the fit accepts and those fills take zero ticks. The final frame is unchanged.
2. **One wipe interval.** Every wipe in the fit starts together. The interval is the longest wipe, not the sum. A wipe on its own still lasts its own duration. The interval is not added to the pen's 65% minimum. Pen-down time stays within 65% of the window. Pen-down time plus that interval still leaves at least 2 s of hold; if the 30% floor would spend that hold, the pen finishes sooner and the hold stays. Fade and pop are unchanged.
3. **Unchanged.** Path order, draw order, stacking, fill geometry, the default 15-frame wipe, objects with `drawDurationTicks: null`, and the rule that the pen stays off during a wipe stay as they are. The fit script prints each object's ink time, fill time, and whether it drew or wiped.

## Addendum — Short hops lift for one frame (C048)

Date: 2026-11-13

Card C048: every gap over 8 px took at least 2 frames, so the short hops between ink contours held the hand on the low part of scene 003. This amends §5 and the 2-frame floor in decision 0024 (C036 §3).

1. **Short hops.** A move of more than `PACED_CHAIN_DISTANCE_PX` (8 px) and at most `PACED_SHORT_HOP_PX` (150 px) lifts for its travel time at the pace ceiling, and at least 1 frame. A move over 150 px still lifts for at least `PACED_MIN_LIFT_FRAMES` (2), which is what the jump gate requires, or longer when the pace ceiling needs it. A start within 8 px still chains with no lift.
2. **Every paced fit.** The same floors apply wherever the paced fit lifts between contours. The gap after a wipe, fade, or pop, before the next drawn object, stays at least `PACED_MIN_LIFT_TICKS`. Objects with `drawDurationTicks: null` are unchanged.
3. **Unchanged.** The 65% refusal, the 2 s hold, the 25% fill cap, path order, and the jump threshold stay as they are.

## Addendum — Anchored reveal while the pen draws (C054)

Date: 2026-11-15

Card C054: a background object tied to a narration word has to appear at that word while the pen is still drawing the character. This amends §3 and §5, and it amends decision 0024 (C053 §1), which said wipe, fade, and pop objects cannot take an anchor. It brings PRD AN-06 forward for this hand-less overlap only.

1. **Anchored reveal.** An anchor on a wipe, fade, or pop object starts that reveal at the word's `startTicks`. The reveal lasts its own `durationTicks`. It does not take a turn in the pen's sequence, and it is not part of the pen's 65% minimum. The pen's strokes, lifts, and the 30–65% band are what they would be without that object in the sequence.
2. **Overlap.** The reveal may run while the pen draws another object. While a pen stroke or lift is active, `renderFrame` composites the pen and hand exactly as it would with no reveal running. The pen stays hidden during a reveal only when no pen stroke or lift is active, which is the §3 behaviour for a reveal that still takes a turn.
3. **Unanchored reveals.** A wipe, fade, or pop with no anchor keeps today's place in the sequence. Wipes with no anchor still share one interval. A scene with no anchors produces the same ticks and frames as the C048 paced fit.
4. **Refusal.** An anchored reveal whose span would start before the scene cue, or run past the scene window, is refused. The message gives the reason. The timing stays as it was.
5. **Unchanged.** Occlusion stays decision 0020 §3. The final frame is identical with or without the anchors. Two pens, a second hand, and slide, scale, or eased reveals stay out of scope.

## Addendum — Fit an anchored reveal inside its scene window (C058)

Date: 2026-11-15

Card C058 implements decision 0041 option 3A. C054 refused an anchored wipe, fade, or pop whose stored duration ran past the scene window (`anchor.past-window`), so a word near the end of a scene could not take a 15-frame wipe that overran by a fraction of a second.

1. **Shorten by the least a frame allows.** When an anchored reveal would end after the window, the paced fit shortens it to the longest whole-frame duration that ends inside the window, which is the smallest reduction a whole-frame duration permits. A reveal that ends exactly on the window boundary is not changed.
2. **What is stored.** The shortened duration is written to the cue's `reveal.durationTicks` and `drawDurationTicks`, so preview, export, and a reopened project all play it. The reveal's mode and wipe direction do not change. The anchor, the scene cue, the word, and the window never move, and a second fit changes nothing.
3. **The limiting constraint.** The reveal constraint is decision 0031 §1: a duration is a positive multiple of one frame. When the word leaves less than one frame before the window ends, no duration fits, and the fit and `setObjectAnchor` refuse with `anchor.past-window`. The message names that one-frame minimum and the time the word leaves. The timing is left unchanged.
4. **Pen gates unchanged.** An anchored reveal is outside the pen's sequence (C054 §1), so its length does not change the pen's strokes, lifts, pace, 30–65% band, or hold. The tests check that the pen's strokes are identical with and without the overrun and that no jump gate trips.
5. **Report.** The paced fit returns `durationFits`: for each shortened reveal, its word, scene-relative start, window, how far it overran, and its duration before and after.
6. **Unchanged.** A reveal with no overrun keeps its start, duration, and geometry. Setting an anchor stores the tie only; the fit is what shortens the reveal. Drawn objects are not shortened: a drawn object already runs at the pace ceiling, and one that cannot finish by the window end still fails with `anchor.too-short`.
