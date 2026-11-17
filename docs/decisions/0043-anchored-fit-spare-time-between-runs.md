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
