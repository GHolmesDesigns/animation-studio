# 0065. A reference scene can break without a blank page

Status: accepted

Date: 2026-11-23

PRD sections affected: none. This refines the pilot motion report (decision 0030). It cites [C069](https://github.com/GHolmesDesigns/animation-studio/issues/142) and decision [0041](0041-c056-wave4-sync-conflict-policy.md) and changes neither. The reference stays read only and never sets a result.

## Context

C069 finds an approved cut's scene starts from its blank-page runs. Some approved cuts change scenes with a wipe, a cut, or a fade instead of a blank page. On 2026-11-23 the report read Bulb & Board's Brightwell cut (1,372 frames, one blank run at frames 0–15) as a single segment matched to scene 008, so scenes 001–007 had no reference start. The Week 1 approved cut has the same shape once: segment 6 draws scene 006 and then fades to an end card, with no blank page between them.

## Decision

1. **A segment also splits when its finished picture changes.** The new segment starts at the first frame the earlier picture starts to go: the first frame of the wipe, the cut, or the fade. That is the same point a blank run's start marks. The finished picture of each segment is still its last steady frame, matched as C069 matches it.
2. **A hold that only adds ink does not split the scene.** On the 240×135 match grid, a cell counts as moved when its luma changes by more than `REFERENCE_PICTURE_NOISE_LUMA` (12). The picture has started to go when the column that lightens the most gains at least `REFERENCE_DEPARTURE_COLUMN_LUMA` (18) mean luma, or the grid's mean luma falls by `REFERENCE_FADE_LUMA` (8) and at least `REFERENCE_GLOBAL_DARKEN_SHARE` (0.45) of the cells get darker. A later settled picture is still the same scene when at most `REFERENCE_LIGHTER_SHARE_MAX` (0.02) of the cells got lighter and no column has passed that departure line, or when the two pictures score at least `REFERENCE_SAME_PICTURE_SSIM` (0.9) and it has not faded. A new picture has settled when it and the frame `REFERENCE_STEADY_FRAMES` earlier score at least `REFERENCE_CONTENT_STEADY_SSIM` (0.97).
3. **A blank page still wins.** A picture change is not recorded across a blank run. A reference with a blank page between every scene, and no other change of picture, keeps C069's segments, matches, starts, differences and baselines.
4. **A picture that matches no still is its own segment**, listed and not used, when it holds steady for `REFERENCE_STEADY_FRAMES` frames. The next scene starts where that picture starts to go. A picture that never holds steady is not its own segment. A still matched twice is still listed, and neither segment is used. A segment with no steady picture is still listed.
5. **Each segment says how it began:** `video-start`, `blank-run` or `picture-change`. The constants above are recorded in the report's `rule` block.

## Consequences

- A wipe or a cut between finished pictures gives each following scene a reference start at that change, and the reference still sets no result.
- An opening picture or an end card that matches no still is listed on its own when it holds steady. Brightwell's opening logo fades in and never holds a steady dark count, so it stays inside scene 001's segment. Scene 001's reference start is the blank run at frame 0.
- Week 1's blank-page scenes stay on the breaks C069 found. Segment 6 may split where 006 fades into the end card. The scorecard sections that recorded the unsplit result are not rewritten.

## Not verified

- How either approved cut looks. The starts are the report's.
