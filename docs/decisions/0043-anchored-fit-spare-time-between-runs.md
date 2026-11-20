# 0043. An anchored fit must not count the pen's trips between runs as spare time

Status: accepted

Date: 2026-11-17

PRD sections affected: TL-04, AN-06

This record states a timing flaw found while building C059 and the fix the owner chose. The owner answered the three open points on 2026-11-17, each as the recommended answer (see "Owner answers"), so the record is accepted. **Nothing here is built yet:** the fix is card C060 ([#127](https://github.com/GHolmesDesigns/animation-studio/issues/127)), which starts after the owner's go-ahead.

It builds on [0042](0042-wave4-pen-busy-wait-rule.md) (a later anchored object waits for the pen), [0041](0041-c056-wave4-sync-conflict-policy.md) (the word start is the gate target, tied objects may share a start), [0031](0031-object-reveal-without-pen.md) (one pen; fills cost no time when there is no spare time) and [0024](0024-object-draw-duration.md) (the paced fit, its pace ceiling, its lift floors and its 30–65% band). It does not change the C055 Fail result in [PR #117](https://github.com/GHolmesDesigns/animation-studio/pull/117), the Wave 3 Pass, or any threshold.

## Context

C059 ([PR #126](https://github.com/GHolmesDesigns/animation-studio/pull/126)) merged on 2026-11-17. Under decision 0042 it lets scenes 003 and 004 of the pilot projects fit with C055's real anchors, where they used to be refused. Its builder then found that the fitted scenes contain very short fill strokes and pen jumps with no lift. The motion report allows no such jump (`docs/pilot/motion-targets.md`: more than 150 px with a lift under 2 frames, gate 0), so the C055 re-run would fail that row on scenes 003 and 004.

### What goes wrong, in plain English

A tick is 1/600 of a second, so a frame is 20 ticks.

The paced fit draws every ink stroke at no more than 5,700 px/s, with a real lift (pen up, travelling) between strokes. It adds up the least time this needs. That is the **pen minimum**. If the pen minimum is below 30% of the scene's drawing window, the fit slows the drawing to fill 30%. The time between the pen minimum and the 30% is the **spare time**, and the spare time is what lets fill strokes take any time at all. With no spare time, fills take zero ticks and the picture ends the same (decision 0031, C043 addendum, item 1).

An anchored scene is split into **runs**: a run starts on its word and the pen draws that run's objects back to back. The fit also works out a minimum for each run on its own.

The flaw is a counting mismatch. The scene's pen minimum includes the lift between the last stroke of one run and the first stroke of the next. No run's own minimum does. The fit computes the spare time as the pen budget minus the sum of the run minimums, so those lifts are counted as spare time even though the pen minimum already holds them.

When the pen minimum is already above the 30% band, the budget equals the pen minimum, and the spare time should be zero. Instead it is exactly the lifts between runs. In these scenes that is a few ticks (see the table). The fit hands them to a run that is allowed to slow down (a run followed by a waiting run is not, decision 0024, C059 addendum, item 3). There they go to fill sweeps: fills may take up to a quarter of the stroke time but never more than the spare time, and the spare time is tiny next to the ink, so fills take all of it. A few ticks shared among many fill sweeps leaves some at one tick, which is far faster than 5,700 px/s. A fill sweep is scheduled with no lift before it, so the pen appears to jump between them.

The unanchored fit has no runs. It uses the whole scene's pen minimum for both numbers, finds no spare time, and gives fills zero ticks. The flaw is therefore specific to anchored fits with two or more runs.

The line responsible (`let extras = penBudget - layouts.reduce(...)` in `fitAnchoredPaced`, `src/project/cues.js`) is the same on `main` as before C059. C059 did not cause it. It made it reachable by letting scenes 003 and 004 fit.

### What was measured

The C059 builder measured the counts in a scratch run (fit only). This session re-ran the same fit-only runner on `main` at `29081ab` (C059 and decision 0042 merged) on 2026-11-17 and got the same counts and the same fitted-state fingerprints for every scene in both cuts. It reads scratch copies of the two C055 project folders, writes nothing under `pilot-eval-*`, and runs no export, motion report or SSIM. The jump counts come from the timeline function the motion report's jump check uses, not from the motion report itself.

| Scene | Window | Pen minimum | 30% band | Spare time computed | Fill strokes of one tick | Fills over 5,700 px/s | Lift-less jumps |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 003 (both cuts) | 7,920 ticks | 4,840 (61%) | 2,376 | 40 ticks (2 frames) | 11 | 16 | 13 |
| 004, first cut | 5,880 ticks | 2,633 (45%) | 1,764 | 20 ticks (1 frame) | 6 | 11 | 5 |
| 004, revised cut | 6,780 ticks | 2,633 (39%) | 2,034 | 20 ticks (1 frame) | 6 | 11 | 5 |
| 005 (both cuts) | 5,920 / 5,020 ticks | 2,126 | 1,776 / 1,506 | 0 (one run) | 0 | 0 | 0 |

The spare time in scenes 003 and 004 equals the lift between their two runs (pen minimum minus the sum of run minimums: 4,840 − 4,800 and 2,633 − 2,613). Every jump involves a fill. Ink never exceeds the ceiling (peak 5,699.9 px/s in scene 003). The pen minimum is above the band in every row, so the band plays no part here.

## Decision

**Spare time is what is left of the pen budget after the whole scene's pen minimum, not after the sum of the run minimums.** When nothing is left, fills take zero ticks, as they do in the unanchored fit. Nothing else in the fit changes: the 5,700 px/s ceiling, lift floors, fill cap, zero-time rules, the 30–65% band, the 2 s hold, the 15-frame word gate, anchors, scene cues, scene windows and every wait stay as they are. No schema change.

There are two ways to write it. Both were tried in scratch copies of `main`, outside the repository, with nothing committed. **The owner chose Variant B** (see "Owner answers").

- **Variant B (chosen): change it only where the pen minimum is already at or above the band.** There the spare time is set to zero. Where the band is above the pen minimum, the line stays as it is today.
- **Variant A (not chosen): change it everywhere.** Spare time is the pen budget minus the larger of the whole pen minimum and the sum of the run minimums. This is the one-line change the C059 builder tried.

| | Scenes 003 and 004, both cuts | Scene 005, both cuts | The seven free-pen cases C059 pins |
| --- | --- | --- | --- |
| Today | 11 / 16 / 13 and 6 / 11 / 5 (table above) | clean | identical by definition |
| Variant B | 0 / 0 / 0 in both scenes; starts, waits and pauses unchanged; scene 003's last stroke ends 2 frames sooner (frame 386.8 to 384.8) | byte-identical | **all seven identical** |
| Variant A | the same result as B | byte-identical | **five of seven change**: the drawing in each shortens by one lift (1,800 to 1,780 ticks in total, one frame), for example a head from 1,019 to 1,002 ticks |

The five that change under Variant A are the cases whose 30% band is above their pen minimum, so they have spare time that the old formula over-counted by one lift. Variant A is the cleaner rule: the anchored fit then spends the same pen time as the unanchored fit. Variant B is the smaller change, and it leaves every case C059 pinned byte for byte.

Variant B has one gap. If a scene's band sits above its pen minimum by less than the lifts between its runs, those lifts still count as spare time and can still reach fill sweeps. No C055 scene is in that range (scenes 003 and 004 are well above the band, and scene 005 has one run), so it was not measured.

## Owner answers (2026-11-17)

The owner answered the three points in chat, each as the recommended answer, so the record is accepted. The answers were relayed to the session that wrote this record. The card is [C060 (#127)](https://github.com/GHolmesDesigns/animation-studio/issues/127), written for these answers.

1. **Where may the "byte-identical for free-pen anchored fits" rule be relaxed?** Answer: **only where the pen minimum is at or above the band (Variant B).** C059 pins free-pen anchored fits as unchanged (decision 0024, C059 addendum, item 7, and the C059 card's acceptance criteria). In the seven cases C059 pins, the rule holds, so `fixtures/anchored-fit/free-pen-timing.json` is not regenerated. The fits that move are anchored fits with two or more runs whose pen minimum is at or above the band: C055's scenes 003 and 004, which `main` did not accept before C059, and any other scene with that shape. The addendum written with C060 lists them.
   - Not chosen: Variant A, which relaxes it for every anchored fit with two or more runs. Five of the seven pinned cases would change by about one frame of drawing, and the fixture file would be regenerated for those five.
   - Not chosen: not relaxing it. The flaw would stay and the C055 re-run is expected to fail the jump gate on scenes 003 and 004. Raising a threshold or excusing the jumps would change what the gate measures, which decision 0042 (answer 3) and the C055 scorecard rule out without the owner's explicit words.

2. **Must the fix be proven on the real scenes 003 and 004 before the C055 re-run?** Answer: **yes, and small test scenes alone are not enough.** The C060 pull request attaches the same fit-only table for both cuts: 0 fill strokes of one tick, 0 over the ceiling and 0 lift-less jumps in scenes 003 and 004; every start, wait and anchor equal to C059's; scene 005 byte-identical to `main`. A small test scene must also have fill sweeps in the run that receives the spare time: C059's attempt to reproduce this on a small scene put the spare ticks on ink strokes instead of fills. Only the export, the motion report and the SSIM gate are left for the C055 re-run itself.
   - Not chosen: building and testing on small scenes only and learning the real result in the re-run. A failure there would cost a full re-export.

3. **What happens to the zero-lift note?** When a run has time to spare before the next word, the fit slows it to end exactly on that word. The next run then starts with no lift. C059's pinned case `runSlowedToNextWord` shows it: the torso's last stroke ends at tick 900 and the arms' first stroke starts at tick 900, a 102 px hop (the builder's figure) with no lift, under the 1-frame minimum that decision 0031 (C048) gives hops of 150 px or less. The same hop at 200 px would trip the jump gate. It comes from the same counting gap as the main flaw (the lift between runs is not reserved), and neither variant above changes it. Answer: **leave it, and record it as a known limit.** It is not fixed in C060, and it is not a separate card for now. After Variant B, none of the six fitted C055 scenes has a hop over 8 px with a zero-tick lift (re-measured with the fit-only runner, extended to count them), so it does not affect the re-run. Without the fix, scenes 003 and 004 have 16 and 11 such hops. The jump gate would catch it automatically in a later scene.
   - Not chosen: reserving the lift when slowing a run toward the next word inside C060. It moves the pinned `runSlowedToNextWord` case, which would be a second relaxation of the byte-identical rule.
   - Not chosen: a separate later card.

## Consequences

- C060 ([#127](https://github.com/GHolmesDesigns/animation-studio/issues/127)) is built as a small fix with Variant B, with fit-only proof on the real scenes 003 and 004 (answer 2). It starts after the owner's go-ahead and before the C055 re-run ([#111](https://github.com/GHolmesDesigns/animation-studio/issues/111)). When it is built, this record gets an addendum that lists the cases that move.
- C055's re-run is not started under this record. It stays behind C060, and its result still comes from its own reports.
- The zero-lift hop stays as it is and is a known limit (answer 3). If a later scene's fit trips the jump gate on it, a card is written then.
- A late start still counts against the 15-frame word gate as decision 0042 says. This record does not make any row pass.
- The fix cannot make ink faster than the ceiling: it only takes spare time away from a run, so ink moves toward the ceiling, never past it. The ink peak stays 5,699.9 px/s in scene 003 and 5,698.9 px/s in scene 004 (re-measured in the scratch copies).
- Fills in the fitted scenes 003 and 004 take zero ticks, as they do in an unanchored paced fit. Decision 0031 says the final frame is unchanged. Nothing was rendered for this record, so the C055 re-run's SSIM gate is the check.

## Not verified

- No export, no motion report, no SSIM and no object-start report were run on any fitted scene. The jump and fill counts are timeline results from the fit-only runner.
- The variants were run in scratch copies and are not in the repository. Their results above are fit and fixture comparisons, not a pull request's tests.
- Variant B's gap (a band slightly above the pen minimum) was not measured on any scene.

## Addendum — What C060 built, and every case whose ticks change (C060)

Date: 2026-11-17

Card C060 ([#127](https://github.com/GHolmesDesigns/animation-studio/issues/127)) builds this record with Variant B. The sentence above that says nothing is built yet no longer holds. The decision itself, and the three owner answers, are unchanged.

### What was built

One line in `fitAnchoredPaced` (`src/project/cues.js`). The spare time is `0` when the pen budget is not above the whole scene's pen minimum, and the old sum when it is:

```js
let extras = penBudget > penFloor
  ? penBudget - layouts.reduce((sum, layout) => sum + layout.drawMin, 0)
  : 0;
```

The pen budget never starts below the pen minimum (`penFloor`), so "not above" means "equal to". The builder found no better one-line form: the other one-line form, Variant A (`penBudget - max(penFloor, sum)`), moves five of the seven pinned cases, as measured when this record was written. The 5,700 px/s ceiling, lift floors, fill cap, zero-time rules, the 30–65% band, the 2 s hold, the 15-frame word gate, anchors, scene cues, scene windows, reveal durations and every wait are untouched. No schema change. `runSlowedToNextWord` is untouched.

### Every case whose ticks change

An anchored fit moves when it has two or more runs, a non-zero lift between a run's last contour and the next run's first contour, and a pen minimum at or above the 30% band. Nothing else moves. The shapes found:

1. **C055 scene 003, both cuts** (pen minimum 4,840, band 2,376; the 40-tick lift between its two runs was counted as spare time). The 40 ticks came off fill sweeps in the last run: 7 on `05-arms-hands`, 29 on `06-screen-windows`, 4 on `30-whiteboard`. The word-tied starts, waits (`04-torso`, `05-arms-hands`), pauses, anchors, scene cue and window are equal. Two **unanchored** objects (neither is in C055's anchor table) drawn after those sweeps start earlier, because the sweeps before them no longer take ticks: `06-screen-windows` by 7 ticks (0.35 frame) and `30-whiteboard` by 36 ticks (1.8 frames). The scene's last stroke, on `30-whiteboard`, ends 40 ticks (2 frames) sooner, frame 386.8 to 384.8. The table in "What was measured" says "starts, waits and pauses unchanged"; that holds for every word-tied start, not for these two followers.
2. **C055 scene 004, both cuts** (pen minimum 2,633; the 20-tick lift between its two runs). `04-legs` (tied to `built`, waiting for the pen) draws in 531 ticks instead of 551 and ends at tick 3,065 instead of 3,085. Every object's start, every wait, pause and anchor is equal. Scene 004's last stroke belongs to `20-whiteboard`, tied to `worked.`, so the scene still ends at the same frame (293.2 first cut, 295.2 revised).
3. **An anchored fit whose pen is free at every word, with two runs and a pen minimum at or above the band.** No fill sweep is involved: the run that has time before the next word used to be slowed by the lift between the runs. A test scene (first word at tick 1,000, second at 3,500, window 5,000; first object 1,000 ticks, lift 40, second object 600) drew the first object in 1,040 ticks and now draws it in 1,000, at the ceiling and not past it. No C055 scene has this shape: ink durations are equal stroke for stroke in all six fitted scenes, and in scenes 003 and 004 the second run waits, which keeps the run before it from being slowed (decision 0024, C059 addendum, item 3). This is the shape that makes the note in decision 0024 (C059 addendum, item 7) necessary.

### Fit-only result on the real scenes

Same runner as the decision (`c059-part2-run-fit.mjs` extended with the zero-lift count, kept outside the repository), scratch copies of both C055 project folders, `origin/main` at `fd59641` against this branch. Nothing under `pilot-eval-*` was written.

| Scene | One-tick fills | Fills over 5,700 px/s | Lift-less jumps | Zero-lift hops over 8 px | Ink peak, px/s | Last stroke ends, frame | Fitted-state fingerprint |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 003, first cut | 11 → 0 | 16 → 0 | 13 → 0 | 16 → 0 | 5,699.9 → 5,699.9 | 386.8 → 384.8 | `147e37c9c0f9accb` → `e7736007d00b2557` |
| 003, revised cut | 11 → 0 | 16 → 0 | 13 → 0 | 16 → 0 | 5,699.9 → 5,699.9 | 386.8 → 384.8 | `147e37c9c0f9accb` → `e7736007d00b2557` |
| 004, first cut | 6 → 0 | 11 → 0 | 5 → 0 | 11 → 0 | 5,698.9 → 5,698.9 | 293.2 → 293.2 | `068e56dcd46f17cc` → `bdcdc2371db36bdf` |
| 004, revised cut | 6 → 0 | 11 → 0 | 5 → 0 | 11 → 0 | 5,698.9 → 5,698.9 | 295.2 → 295.2 | `2222280866870e9f` → `313e9910f6e0c831` |
| 005, first cut | 0 | 0 | 0 | 0 | 5,680.5 | 172.2 | `d254671a142c3b1d`, identical |
| 005, revised cut | 0 | 0 | 0 | 0 | 5,680.5 | 127.2 | `9e5d8d0ed40f731a`, identical |

Every wait (start, word, wait ticks, held-by), pause and anchor count is equal between the two runs, and all six scenes are accepted on both. No ink stroke changed length: ink durations are equal stroke for stroke, and the ink peak is the same. Fills in scenes 003 and 004 now take zero ticks, so none is faster than the ceiling.

### What did not move

- The seven cases in `fixtures/anchored-fit/free-pen-timing.json` match byte for byte, and that file was not regenerated. All seven have a band above the pen minimum.
- `fixtures/anchored-fit/no-anchor-timing.json` matches byte for byte.
- `fixtures/anchored-fit/spare-time-timing.json` is new. It holds four cases generated on `origin/main` at `fd59641` with `cues.js` unchanged, from a scene with fill sweeps in the second run: two anchored fits with the band above the pen minimum (a 40-tick and a 20-tick lift between the runs; the fill sweeps take 200 ticks and the 30% band is spent) and the same scene with no anchors at two window sizes. All four match byte for byte after the change. Variant A would not have matched the first two.

### Variant B's gap, now measured

If the band is above the pen minimum by less than the lift between the runs, the lift is still counted as spare time and still reaches the fill sweeps. A test scene with a pen minimum of 1,640 ticks and a 30% band of 1,641 (window 5,467) gives its fill sweeps 41 ticks, 40 of them the lift, and leaves 7 of 24 fills at one tick, before and after C060. No C055 scene is in that range. The owner chose Variant B knowing this (answer 1), so it is a known limit and not part of C060. A scene that hits it shows up in the motion report's jump gate.

### The zero-lift hop

Unchanged and recorded as a known limit (answer 3). After the change none of the six fitted C055 scenes has a hop over 8 px with a zero-tick lift (16 in scene 003 and 11 in scene 004 before).

### What was and was not verified

Verified on this branch: the new tests fail on the `origin/main` source and pass on the branch; the seven pinned cases and the new fixture match; the fit-only runner gives the table above; `npm run qa` and `npm run check:version-bump` pass locally.

Not verified, and left to the C055 re-run ([#111](https://github.com/GHolmesDesigns/animation-studio/issues/111)): the export, the motion report, the SSIM gate and the object-start report. The counts above come from the timeline function the motion report's jump check uses, not from the motion report itself. Decision 0031 says the final frame is unchanged when fills take no ticks; nothing was rendered here to show it.

## Addendum — Lifts for fill sweeps that take pen time (C074)

C074 ([#157](https://github.com/GHolmesDesigns/animation-studio/issues/157)) closes the jump that C070 run 3 left in scene 006 ([0049](0049-c070-week1-full-production-result.md)). It changes no gate, pace ceiling, short-hop floor or fill cap.

### What the evidence showed

The card expected scene 006's fill sweeps to take zero ticks. They did not: on `main` the three sweeps in the jumps took 16, 1 and 1 ticks, each straight after the last stroke (342, 473 and 251 px away, gap 0). A sweep that takes ticks is a pen stroke to the jump gate, and the paced fit reserved no lift before it. A sweep that takes no ticks is not a pen stroke, so the gate never sees its move.

The first attempt followed the card's wording: count a lift for every move over 150 px into, between or out of fill sweeps in the pen minimum. It was measured on C070 run 3's saved project and **rejected**. The minimum grew by hundreds of ticks in scenes 001 and 002 (scene 001's drawing went from 3,209 to 4,129 ticks) because those scenes hold hundreds of zero-tick sweeps, and scenes 003 and 007 were refused as `duration.too-dense`. Those lifts protect no visible move.

### What was built

The lifts are paid for in `schedulePacedDrawing` (`src/project/draw-duration.js`), after the spare time is shared out, and only for sweeps that take pen time:

- The pen minimum, the minimum of each run and every refusal are unchanged, so no fit that was accepted is now refused.
- Every move of more than 150 px into, between or out of a sweep that takes pen time gets `PACED_MIN_LIFT_TICKS`, never less than the lift the gap already had. Moves of 150 px or less add nothing.
- The lifts come out of the time those sweeps were given. The pen time of the scene or run, and so every start, wait and pause, stays as it was.
- If the sweeps' time cannot pay the lifts and leave a tick for each sweep, the last sweeps give up their time and take none, as with no spare time. What the sweeps do not use goes to the contour strokes, which only slow down.
- Both the unanchored fit and each run of the anchored fit use `schedulePacedDrawing`, so both are covered.

### Every case whose ticks change

- **Fits where sweeps over 150 px from the pen or from each other received spare ticks.** Their sweeps take fewer ticks (often none), the ink may take a few ticks more, and sweeps that remain have a lift of at least 2 frames before them. Nothing else moves.
- **Fits where every sweep move is 150 px or less, or where no sweep takes pen time:** byte-identical.

Measured by refitting each scene of C070 run 3's saved project in memory (window: cue to next cue; the last scene to the narration's end), on `main` and on this branch:

| Scene | Drawing ticks | Jumps over 150 px with a lift under 2 frames | Timing and cues |
| --- | --- | --- | --- |
| 001, 002, 003, 004, 005, 007 | equal | 0 and 0 | identical |
| 006 | 1,278 and 1,278 | **3 → 0** | changed: the three sweeps and the ink |

All seven scenes still fit. The C067 phrases plan (scenes 003–005, `produce`) gives the same `project.json` (sha256 `031ec7b0…`) and the same MP4 (sha256 `2636aa09…`) on `main` and on this branch. The seven pinned cases in `fixtures/anchored-fit/free-pen-timing.json`, `no-anchor-timing.json` and `spare-time-timing.json` match byte for byte.

### Test scenes

`fillSweepScene` (`src/project/testing/fill-sweep-scenes.js`) gained `sweeps: 'near' | 'distant'`. `near` is the default and places the sweeps in one back-and-forth pass, which keeps `spare-time-timing.json` as it was. `distant` is the layout C060's comments describe, about 200 px between sweeps, and is what the new anchored test uses.

### What was and was not verified

Verified: the three new tests fail on the `main` source and pass here; `npm run qa` passes; the in-memory refit above. Not verified: a new export or motion report of Week 1. Re-running Week 1 is C077 ([#160](https://github.com/GHolmesDesigns/animation-studio/issues/160)).
