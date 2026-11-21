# 0057. Leave the paced lift rules unchanged; path order and short-hop changes wait

Status: accepted

Date: 2026-11-21

PRD sections affected: AN-04; cites decisions [0031](0031-object-reveal-without-pen.md), [0051](0051-dense-scene-fit-drawing-share.md), and C048's short-hop floor (decision [0048](0048-start-a-closing-scene-with-no-words-by-rule.md)). It does **not** change [0056](0056-c081-week1-clear-rerun-result.md).

## Context

C081 passes with 24 of Week 1's 40 layers wiped (22 for density, two C080 clears). Decision 0051 §2 left dropping the 1-frame short-hop floor (option A) for a later choice if Week 1 still needed too many wipes. C083 ([#175](https://github.com/GHolmesDesigns/animation-studio/issues/175)) measured, in memory on C070 run 2's saved project (SHA-256 of `project.json` `21182b480dc2d759d27a32d2989f34a12c114ca28b3b35b59c4976ca9ccee217`) and plan v3's 22 density wipes, path-order and lift options. The probe lives outside the repository (`pilot-eval-c083/probe/`). Nothing was merged from the probe. No code, threshold, rule or art changed in this card.

**Options measured**

| Id | Change |
| --- | --- |
| baseline | C081's rules (reading-order shapes, 1-frame short hop, 5,700 px/s) |
| P1 | Next shape is the one whose nearer end is closest to the pen; each shape still finishes first |
| P2 | Next contour inside a layer is the nearer end to the pen, across shapes |
| A | Hops of at most 150 px lift for travel time only (no 1-frame floor; C073's A) |
| S | Contours longer than 150 px may draw at up to 11,400 px/s |
| Combinations | P1 and P2 are alternatives; each may combine with A and/or S; A+S with neither P |

**Week 1 need, fewest of plan v3's 22 density wipes, pen layers**

Available is 80% of each scene window. Pen layers = 42 project layers − density wipes − the two C080 clears kept wiped when grading. Full tables are in `pilot-eval-c083/probe/out/lift-options.md`.

| Option | Density wipes | Pen layers | C067 / C065 |
| --- | ---: | ---: | --- |
| **baseline** | **8** | **32** | **byte-identical** |
| P1, P2, A, S, P1+S, P2+S, A+S | 6 | 34 | move 003–005 |
| P1+A, P2+A | 5 | 35 | move 003–005 |
| P1+A+S | 4 | 36 | move 003–005 |
| P2+A+S | 3 | 37 | move 003–005 |

Baseline's eight are the same set decision 0051 named under B80 (001 three, 002 two, 006 three). Scenes 003–005 fit with none of plan v3's Wave 3 density wipes under today's 80% cap.

**Graded rows on each option's fewest-wipe plan** (C080-style render; whole-video hand band 43–66%)

| Option | Named Fails |
| --- | --- |
| baseline | 002 `01-character` start late. (006 speed rows are `na` when the pen draws nothing; not a Fail.) |
| P1 | 002 character start late; 003 `02-head` start late; 006 median hand height 70.5% |
| P2 | 003 `02-head` start late; 006 median hand height 71.2% |
| A | 006 median hand height 68.1% |
| S | 006 median hand height 72.1%; 007 speed p50 8,384 |
| P1+A | 001 hand 38.6%; 002 hand 66.0%; 006 hand 29.9% |
| P1+S | 006 hand 72.5%; 007 speed p50 8,044 |
| P1+A+S | 006 hand 30.9%; 007 speed p50 7,967 |
| P2+A | 001 hand 35.9%; 003 `02-head` start late; 006 hand 30.4% |
| P2+S | 003 `02-head` start late; 006 hand 71.1%; 007 speed p50 8,044 |
| P2+A+S | 001 hand 32.8%; 006 hand 32.5%; 007 speed p50 7,967 |
| A+S | 006 hand 70.2%; 007 speed p50 8,282 and p90 14,639 |

Every option that includes S fails a speed gate. Every option that restores pen drawing in 006 fails the hand-height band on that scene under the fewest density set. Combinations with A that keep 006's character drawn also pull 001 (and sometimes 006) below the band.

## Decision

1. **Choose none.** The paced fit keeps today's path order, the 1-frame short-hop floor (C048), and the 5,700 px/s ceiling. Decision 0051 §2's deferred cost is **not** taken in this card.
2. **Do not take P1, P2, A, or S.** Path order and A move the C065 and C067 regression cuts (scenes 003–005). S fails the speed p50 gate on 007. The fewest-wipe plans under those options also fail hand-height or start rows that C081 had cleared.
3. **Under today's rules, only eight of plan v3's 22 density wipes are required for fit.** That is the set decision 0051 already named. C084 may propose those eight; drawing the Wave 3 layers again is a plan choice, not a lift-rule change. C085 is where that plan is scored.
4. **Decision 0056 is unchanged.** C081's Pass and rows stand.
5. **No code in this card.** There is no build card for a lift-rule change from this choice. Decision 0051 §2 stays available if a later Week 1 run still needs more layers on the pen after C084's fewest-wipe proposal.

## Consequences

- **What would have changed if P2 or A had been chosen:** `src/scene/line-art.js` path order (P2) and/or `PACED_SHORT_HOP_MIN_LIFT_FRAMES` (A), with C065 and C067 regression baselines recorded again.
- **What this card changes for the next run:** nothing in the engine. The measured fewest density set under baseline is eight wipes and 32 pen layers (versus C081's 16), before any lift-rule change.
- **Not chosen, still measured:** P2+A+S cuts density wipes to three but fails hand height and speed. P2 or A alone cut to six and still fail a 006 hand-height or start row on the fewest-wipe plan.

## Not verified

- How a new path order looks to a viewer. That is C085's cut and the owner's eye, if a later card takes P1 or P2.
- Whether C084's fewest-eight plan Passes end-to-end once Wave 3 layers return to the pen. Baseline's probe already saw a late start on 002's character under that wipe set.
