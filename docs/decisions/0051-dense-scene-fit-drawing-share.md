# 0051. Raise the paced fit's drawing-share cap to 80% so a dense scene has more room

Status: accepted

Date: 2026-11-20

PRD sections affected: AN-04; amends decision [0024](0024-object-draw-duration.md) C036 addendum §2 only. Cites [0048](0048-start-a-closing-scene-with-no-words-by-rule.md) / C048 for the short-hop floor, which this record does **not** change, and [0049](0049-c070-week1-full-production-result.md) for the Week 1 density that forced ten wipes.

## Context

C070 run 2 refused scene 001 at the pace ceiling: 25.17 s of drawing against 8.71 s available (65% of a 13.40 s window). Scenes 002, 003 and 006 were too dense as well. Most of that need is lifts between consecutive strokes, not line travel. To finish the Week 1 video the owner wiped ten more layers (decision 0049 option B). Wiping 003's whiteboard is why 003 now fails the hand-height gate.

C073 ([#156](https://github.com/GHolmesDesigns/animation-studio/issues/156)) measured, in memory on run 2's saved project (SHA-256 of `project.json` `21182b480dc2d759d27a32d2989f34a12c114ca28b3b35b59c4976ca9ccee217`), three families of constant change and their combinations. The probe lives outside the repository (`pilot-eval-c073/probe/`) and overrides `src/scene/timeline.js` through a Node loader. Nothing was merged from the probe. No code, threshold or rule changed in this card.

**Options measured**

| Id | Change |
| --- | --- |
| A | Hops of at most 150 px lift only for their travel time at the ceiling (no 1-frame floor). The jump gate still counts only moves over 150 px. |
| B75 / B80 | `PACED_DRAWING_SHARE_MAX` rises from 0.65 to 0.75, and to 0.80 (the top of the drawing-share gate). |
| C12 / C16 | `PACED_CHAIN_DISTANCE_PX` rises from 8 to 12, and to 16. |
| Combinations | Every pairing of A, one B value and one C value. |

**Week 1 need against available, and the fewest of option B's ten wipes still required**

Needs under A or C are the probe's refused totals. Needs under B alone stay the baseline totals (the share cap does not change the pen minimum). "Available" is `floor(share × window)`. Wipe lists are subsets of C070 option B's ten.

| Option | 001 need / avail / wipes | 002 | 003 | 006 | 004, 005, 007 | Wipes left (of 10) |
| --- | --- | --- | --- | --- | --- | ---: |
| baseline | 25.17 / 8.71 / 3 | 20.29 / 7.28 / 3 | 8.07 / 7.74 / 1 | 17.81 / 4.62 / 3 | fit / 0 | **10** |
| A | 19.37 / 8.71 / 2 | 16.40 / 7.28 / 2 | fits / 0 | 14.95 / 4.62 / 3 | fit / 0 | 7 |
| B75 | 25.17 / 10.05 / 3 | 20.29 / 8.40 / 3 | fits (8.07 ≤ 8.93) / 0 | 17.81 / 5.33 / 3 | fit / 0 | 9 |
| **B80** | 25.17 / 10.72 / 3 | 20.29 / 8.96 / **2** | fits (8.07 ≤ 9.52) / 0 | 17.81 / 5.68 / 3 | fit / 0 | **8** |
| C12 | 24.88 / 8.71 / 3 | 19.85 / 7.28 / 3 | 8.04 / 7.74 / 1 | 17.74 / 4.62 / 3 | fit / 0 | 10 |
| C16 | 24.44 / 8.71 / 3 | 19.52 / 7.28 / 3 | 8.04 / 7.74 / 1 | 17.64 / 4.62 / 3 | fit / 0 | 10 |
| A+B75 | 19.37 / 10.05 / 2 | 16.40 / 8.40 / 2 | fits / 0 | 14.95 / 5.33 / **2** | fit / 0 | 6 |
| A+B80 | 19.37 / 10.72 / 2 | 16.40 / 8.96 / 2 | fits / 0 | 14.95 / 5.68 / 2 | fit / 0 | 6 |
| A+C12 | 19.35 / 8.71 / 2 | 16.38 / 7.28 / 2 | fits / 0 | 14.95 / 4.62 / 3 | fit / 0 | 7 |
| A+C16 | 19.30 / 8.71 / 2 | 16.34 / 7.28 / 2 | fits / 0 | 14.94 / 4.62 / 3 | fit / 0 | 7 |
| B75+C12 | 24.88 / 10.05 / 3 | 19.85 / 8.40 / 3 | fits / 0 | 17.74 / 5.33 / 3 | fit / 0 | 9 |
| B75+C16 | 24.44 / 10.05 / 3 | 19.52 / 8.40 / 3 | fits / 0 | 17.64 / 5.33 / 3 | fit / 0 | 9 |
| B80+C12 | 24.88 / 10.72 / 3 | 19.85 / 8.96 / 2 | fits / 0 | 17.74 / 5.68 / 3 | fit / 0 | 8 |
| B80+C16 | 24.44 / 10.72 / 3 | 19.52 / 8.96 / 2 | fits / 0 | 17.64 / 5.68 / 3 | fit / 0 | 8 |
| A+B75+C12 | 19.35 / 10.05 / 2 | 16.38 / 8.40 / 2 | fits / 0 | 14.95 / 5.33 / 2 | fit / 0 | 6 |
| A+B75+C16 | 19.30 / 10.05 / 2 | 16.34 / 8.40 / 2 | fits / 0 | 14.94 / 5.33 / 2 | fit / 0 | 6 |
| A+B80+C12 | 19.35 / 10.72 / 2 | 16.38 / 8.96 / 2 | fits / 0 | 14.95 / 5.68 / 2 | fit / 0 | 6 |
| A+B80+C16 | 19.30 / 10.72 / 2 | 16.34 / 8.96 / 2 | fits / 0 | 14.94 / 5.68 / 2 | fit / 0 | 6 |

Wipe names for each "fewest" set match the probe output in `pilot-eval-c073/probe/out/fit-options.md`. No option fitted 001, 002 or 006 with zero of those wipes.

**C067 phrases plan and C065 regression plan**

Re-fitting the saved C067 phrases project and the C065 regression project under each option, then comparing authored stroke, cue and duration ticks:

| Option | C067 phrases | C065 regression |
| --- | --- | --- |
| baseline, B75, B80 | byte-identical (no scene moves) | byte-identical |
| C12, B75+C12, B80+C12 | moves 003, 004 | moves 003, 004 |
| A, C16, and every combination that includes A or C16 | moves 003, 004, 005 | moves 003, 004, 005 |

## Decision

1. **Choose option B80.** `PACED_DRAWING_SHARE_MAX` becomes **0.80**. The paced fit may use up to 80% of the narration window for drawing, matching the top of the drawing-share gate. Decision 0024 C036 addendum §2's 65% cap is amended to 80%. The 30% floor is unchanged.
2. **Do not take A or C in this card.** Dropping the 1-frame short-hop floor (A) or widening the chain distance (C) moves the C067 phrases and C065 regression cuts. A+B80 would cut the remaining wipes from eight to six, but that cost is left for a later choice if the next Week 1 run still needs too many wipes.
3. **C048's short-hop floor and the 2-frame floor for moves over 150 px stay as they are.** This record changes only the drawing-share cap.
4. **No code in this card.** The build card implements §1. Built by C078 ([#165](https://github.com/GHolmesDesigns/animation-studio/issues/165)): `PACED_DRAWING_SHARE_MAX` is 0.80, and a refusal names 80% of the window.

## Consequences

- **Week 1 under B80, still on run 2's art.** Scene 003 fits with no extra wipe, so the next plan can keep `30-whiteboard` on the pen (the wipe that pulled hand height down in C070 run 3). Scene 002 needs two of option B's three wipes (`10-desk-front`, `20-whiteboard`), not three. Scenes 001 and 006 still need all three of their option-B wipes each. Total: **eight** of the ten, under the card's "fewer than ten" aim.
- **C067 and C065 keep their current project and MP4 bytes** under this choice alone. Options that include A or C would not.
- **What the build card changes:** `PACED_DRAWING_SHARE_MAX` in `src/scene/timeline.js` (and any copy or test that hard-codes 0.65 as the paced cap). Refusal messages that say "65% of the window" must say 80%.
- **Not chosen, still measured:** A alone saves three wipes including 003's, but retimes 003–005 on both regression plans. A+B80 saves four wipes versus baseline. C alone barely moves the pen minimum and still needs all ten wipes.

## Not verified

- How a longer drawing share looks on screen. That is the Week 1 re-run's report (C077).
- Whether eight wipes are still too many for hand height and jumps once B80 is built.
