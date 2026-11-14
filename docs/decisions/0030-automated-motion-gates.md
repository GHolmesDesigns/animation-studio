# 0030. Automated motion gates are Wave 3 pass/fail authority

Status: accepted

Date: 2026-11-12

PRD sections affected: 16.3, AN-01, AN-04

## Context

Waves 1 and 2 scored motion by owner watch-throughs (decisions 0018, 0019, 0022, 0023). C029 passed that review, but measurement of its first cut showed drawing shares of 86–91%, multi-second mid-draw stalls, and no hand on screen. Wave 3 needs a shared, repeatable gate so C035–C040 can clear motion rows without another frame-by-frame sitting.

## Decision

1. **`scripts/motion-report.mjs` is the motion score.** One command on an exported cut writes JSON, a one-page Markdown summary, a 1-fps contact sheet, and a flagged-frame strip. Video metrics come from decoded frames; timeline metrics come from `resolveTimeline` and `penPlacement` when a project is supplied.
2. **Gates in `docs/pilot/motion-targets.md` are pass/fail authority** for Wave 3 motion rows. The owner approves that table once (baseline measured values plus the proposed thresholds). The owner reads the one-page report; frame-by-frame review is not required to set Pass or Fail.
3. **AI review of the contact sheet or flagged strip may add notes but never sets a result.**
4. **Baseline media stays outside the repository.** CI runs the report only on the generated synthetic fixture.
5. **Speed caveat.** Baseline speed is hand-centroid; the engine metric is pen tip. The report states which source it scored. After C039, re-check centroid speed on a cut with a hand before locking the speed gate.

## Consequences

- C035–C039 treat Fail rows from this report as the acceptance evidence they must clear.
- Owner-run reports on the C029 first cut and the Week 1 baseline excerpt are recorded on the pull request, separate from local and CI results.
- No change to engine timing, fills, pen, hand, or draw order in this card.

## Addendum — The jump gate scores the pen's drawn path (C046)

Date: 2026-11-13

Card C046: the jump gate walked every stroke in draw order, including strokes the pen never visits. All 168 / 138 / 225 jumps the C040 report counted in scenes 003–005 had a zero-time stroke at one end or both (wiped layers' strokes stamped at the wipe's end, and zero-time fills), while every real pen move over 150 px already lifted for at least 2 frames. This amends §1.

1. **Scope.** Jumps and lifts are scored between consecutive pen strokes, the same `penStrokes` list the renderer places the pen on (decision 0021 addendum): positive duration, and not on an object revealed by a wipe, fade or pop. A project scene's wipe, fade and pop spans are attached before scoring.
2. **Threshold unchanged.** A jump is still a move of more than 150 px with a lift under 2 frames, and the gate is still 0. A real short lift between drawn strokes is still counted.

## Addendum — An object's start is its first on-screen change (C047)

Date: 2026-11-13

Card C047: the character-first gate read each object's start from stroke ticks. A wiped, faded, or popped layer's strokes are stamped at the end of the reveal, so the report put scene 003's background wipes at frame 15 when they appeared at frame 0. A wipe that began before the character could pass. This amends §1.

1. **Start frame.** A wipe, fade, or pop object starts at the first frame of its span in `timeline.reveals`. A drawn object starts at its first stroke. Drawn objects keep that stroke start; only the three reveal modes change.
2. **Gate unchanged.** The character's earliest object must start at or before every other object. A reveal that begins before the character fails. Thresholds are not retuned.

## Addendum — Hand height is listed per object (C048)

Date: 2026-11-13

Card C048: a scene-level median does not say which object is holding the hand low. This amends §1.

1. **Per object.** When a project is supplied, each scene lists every object's hand frames and median hand height. A frame belongs to the object the pen is drawing or traveling toward, from the project timeline. Frames with no skin-coloured blob are not counted. The JSON stays deterministic.
2. **A Fail names the object.** When the scene median is outside 45–65%, the hand-height row names the object on the failing side of the band that holds the hand for the most frames. The band is unchanged.

## Addendum — The drawing window starts at 1% coverage (C049)

Date: 2026-11-14

Card C049: the window started when coverage reached 5% of the fullest frame without a hand. Since C047 every scene draws the head first, and that line work stays under 5% of the finished picture, which includes the wiped background. The report was skipping the opening strokes, so they did not count toward drawing share, hold, stall, hand on screen, hand height, or hand speed. This amends §1.

1. **Window.** The drawing window runs from the first frame at or above 1% coverage (`DRAW_COVERAGE_START` = 0.01) through the first frame at or above 95% coverage. A frame under 1% is encoder noise or a blank page and does not start the window. Every video row uses that same window.
2. **Baseline.** On the approved Week 1 excerpt the window already starts at frame 0 in scenes 003, 004, and 005, at either 5% or 1%. The 2026-11-14 re-run matches the C034 report on every video gate. Scene 005 hand-centroid p90 remains 13,248 px/s, above the 12,600 cap, which is the value that report already recorded (the table's ~14k). This addendum does not retune a gate. The 95% end and the stall rise rate stay as they are.
