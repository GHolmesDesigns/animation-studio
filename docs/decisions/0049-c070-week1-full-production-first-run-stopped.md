# 0049. C070 Week 1 full production: the first run stopped at scene 007's path proposals

Status: proposed

Date: 2026-11-20

PRD sections affected: 15, 16

Cites decisions [0002](0002-measure-revision-before-full-production.md), [0029](0029-c029-wave2-matched-comparison-pass.md), [0037](0037-wave3-motion-result-pass.md), [0046](0046-c055-wave4-sync-result-pass-under-0045.md), [0047](0047-propose-scene-cues-and-object-words-from-the-narration.md) and [0048](0048-start-a-closing-scene-with-no-words-by-rule.md). It records a run that stopped. It does not change 0029, 0037 or 0046, which stay the results of their own runs.

## Context

C070 ([#143](https://github.com/GHolmesDesigns/animation-studio/issues/143)) is the first full-production measurement that decision 0002 asked for. The aim is the whole Week 1 video, produced from the layered PSD and the full narration with the pilot workflow, scored against the approved full cut, and timed by activity. Its inputs are the ones in [`week1-full-manifest.md`](../pilot/week1-full-manifest.md) (C063).

The plan, `pilot-eval-c070/week1-full/production-plan.json` (outside the repository), gives:
- scenes 001–006 the opening phrases from the manifest;
- scene 007 `"phrase": null`, per decision 0048;
- no `cueTicks` and no `cueWord`;
- no object `word`;
- the character layers' `character` flags;
- the Wave 3 wipes on scenes 003–005 (14 objects), as the C067 and C071 phrase-only plans had them.

It names no words file, so the narration would have been transcribed inside the run.

`node scripts/produce.mjs` ran on `main` at `6ee292a` on 2026-11-20, at 15:05:18–15:05:34 UTC. It stopped after 16 s:
- intake passed for all seven scenes;
- the handoffs, path proposals and assembly of scenes 001–006 passed;
- scene 007's handoff passed;
- the `paths` step refused scene 007:

```text
STOP paths 007
[input.no-line-art] 20-circles: No ink lines were found: the image has no dark strokes on a transparent or light background.
```

**Why it refused.** Layer `20-circles` is three yellow outlines. The line-art tracer counts an opaque pixel as ink only when its luminance is 128 or less (`LINE_ART.inkLuminanceMax` in `src/scene/line-art.js`). The circles' opaque pixels are at luminance 202–221 (10th to 90th percentile), and none is at 128 or below. Every layer traced in Waves 1–4, and every other Week 1 layer, is dark ink.

A read-only probe ran `proposePaths` on scene 007's three handoff layers (`pilot-eval-c070/probe/`). `10-whiteboard-chair` and `30-title-words` both trace, so `20-circles` is the only layer in the plan that the tracer refuses.

**Why the plan cannot get past it.** The `paths` step proposes paths for every layer before the `objects` step applies any reveal mode. So giving `20-circles` a wipe, fade or pop in the plan would still reach the same refusal. The card allows only a change to a `word` or `reveal`. It does not allow a change to the code, a threshold, a rule or the art.

## Decision

1. **The first C070 run is Fail as run: it stopped at `paths`, scene 007 (`20-circles`, `input.no-line-art`).** The run never reached transcription, the proposal, the cues, the fits, freeze, export or the report. No cut, `proposal.json`, scene result, sync row, final-frame SSIM or whole-video check is claimed.
2. **Nothing was changed to get past it.** No code, threshold, rule, anchor rule, plan value or art was changed after the refusal. Everything the run wrote is kept, in `pilot-eval-c070/week1-full/run1/` with its run log.
3. **No approved-cut timing went into the run.** The run log lists 7 cues, all `"form": "phrase"` and none set by hand. Its inputs are the plan, the PSD, the narration and the hand art. The approved cut was not read.
4. **The time measurement is not taken from this run.** It has no render wait: none of transcription, a fit, freeze, export or the report ran. Its other command steps took 16.0 s. No hands-on minutes were entered for it. C063's 15 minutes of artwork preparation will be entered in the output folder of the run that completes.
5. **Decisions 0002, 0029, 0037 and 0046 are not changed.** 0002's full-production measurement is still open.

## Consequences

- C070 stays open. Producing scene 007 needs a change outside this card, made in a new card, and the owner chooses which. Two options:
  - **Trace coloured line art.** A layer with transparent background would count strongly coloured strokes as ink. This is a change to a line-art intake rule, and needs its own decision record. Scene 007's circles would then be drawn by the pen, as the rest of the scene is.
  - **Skip path tracing for layers that the pen does not draw.** A layer the plan reveals by wipe, fade or pop would get no path proposals. The owner would then give `20-circles` such a reveal in the plan, which the card allows and logs as hands-on minutes.

  Changing the art itself is not one of the options: still 007 is the owner's approved picture (C063).
- Once that card lands, C070 runs again with a new output folder. This run is kept beside the new one, as the card requires, and the decision record for the new run states the C070 result.
- Scenes 001–006 passed every step up to the fits. Their path proposals resolved 133 / 98 / 49 / 123 / 165 / 94 regions automatically. The steps after `paths` have never run on these scenes or on the full narration, so the next run can still stop at a later step.

## Not verified

- Anything after `paths`: the transcription of the full narration, the proposal, the fits, the export and the report. In particular, nobody knows yet whether the fits accept scenes 001, 002 and 006, whose layers had never been fitted before.
- That `20-circles` is the only layer the tracer will ever refuse. The probe covers the three scene 007 layers, and the run covers scenes 001–006.
- How any of it looks. Nobody watched anything, and there is nothing to watch yet.
