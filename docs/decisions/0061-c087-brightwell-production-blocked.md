# 0061. C087 Brightwell full production is blocked on path tracing for plan reveals

Status: proposed

Date: 2026-11-23

PRD sections affected: 15, 16

Cites decisions [0002](0002-measure-revision-before-full-production.md), [0047](0047-propose-scene-cues-and-object-words-from-the-narration.md), [0050](0050-trace-a-layer-drawn-only-in-coloured-lines.md), [0056](0056-c081-week1-clear-rerun-result.md) and [0059](0059-c085-week1-fewest-wipes-result.md). It does not change 0002, 0047, 0050, 0056 or 0059. C085's Week 1 fewest-wipes Fail stays as recorded.

## Context

C087 ([#179](https://github.com/GHolmesDesigns/animation-studio/issues/179)) produces the whole Brightwell render from C086's inputs under the same gates C085 used, with final-frame SSIM against C086's stills and no reference cut. Code changes are out of scope. A refusal is handled as in C070: record where and why, keep everything, and stop. A defect in the code becomes a new card, as C072 did for Week 1.

Plan v1 gives each scene only its opening phrase (decision 0047). Scene 008 has words of its own, so there is no `"phrase": null`. C086 recorded no character layers and no reference cut. The plan sets no reveals, no `cueTicks`, no `cueWord` and no object `word`. Scene 007's phrase uses the transcribed opening "Plan start…" (whisper); the outline's "Plans start…" does not match decision 0047's first-word rule.

The numbers, hashes and file paths are in the scorecard section "Wave 8 Brightwell full production (C087)". The runs are outside the repository, in `pilot-eval-c087/brightwell-full/`. Code is `main` `5d7ae7d`.

| Run | Plan | Outcome |
| --- | --- | --- |
| 1 | v1 (`4c1dae21…`): opening phrases only | **Stopped** at `paths`, scene 001: `01-rain` → `input.no-line-art` |
| 2 (probe) | v2 (`cf01f576…`): v1 plus left-to-right wipes on the four layers that refuse path proposal | **Stopped** at the same place. A plan wipe does not skip path tracing |

A read-only probe of every Brightwell layer's PNG found four refusals: `001/01-rain` (`input.no-line-art`: solid colour, no strokes), and `004/41-logo`, `005/51-logo`, `007/71-logo` (`input.not-line-art`). The other 26 layers propose.

## Decision

1. **The C087 result so far is Fail (refused).** Run 1 stopped at path proposals for scene 001. There was no export, no motion report and no whole-video score. The Pass condition is not met.
2. **Changing a reveal in the plan cannot clear this refusal today.** `produce.mjs` runs `proposePaths` on every handoff layer before any reveal is applied. Run 2 proved that wiping `01-rain` still refuses at `paths` with the same code.
3. **This is a code defect, not an art or plan defect.** Decision 0050 offered two fixes for C070's yellow circles; the owner chose colour tracing. The other option — skip path tracing for layers the pen does not draw — was left unchosen. Brightwell needs that option for solid fills and logos the plan may wipe. C089 ([#186](https://github.com/GHolmesDesigns/animation-studio/issues/186)) is that card. C087 stays open and blocked on it.
4. **Nothing was tuned in C087.** No code, threshold, rule or Brightwell art changed. Decisions 0002, 0047, 0050, 0056 and 0059 are not changed.
5. **Time so far (decision 0002).** Hands-on time is not yet entered with `log-time.mjs` in a completed run folder. C086's 30 minutes of artwork preparation remain to be logged when a run completes. Render wait on run 1 is intake + handoff + failed paths only (about 2.4 s in the run log). The path-refusal probe is outside the run log.

## Consequences

- Brightwell's full-production measurement under decision 0002 is not finished.
- After C089 merges, C087 continues: pin wipes (or other non-draw reveals) on the layers that cannot be traced, re-run produce, score twice with `--whole-video` (no `--reference`), and finish the scorecard and this record's Pass or Fail.
- C088 ([#180](https://github.com/GHolmesDesigns/animation-studio/issues/180)) still needs a completed cut from C087.

## Not verified

- How the cut looks. There is no cut yet.
- Graded rows, start rows, pen waits, whole-video checks and final-frame SSIM for Brightwell.
