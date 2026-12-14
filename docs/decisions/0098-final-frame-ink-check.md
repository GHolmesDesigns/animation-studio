# 0098. Fail a whole-video report when a finished scene's ink differs from its still

Status: accepted (the owner asked for [C167 (#353)](https://github.com/GHolmesDesigns/animation-studio/issues/353) to be built on 2026-12-14, after being told the 100-pixel limit)

Date: 2026-12-14

PRD sections affected: 16.1, 16.3

Cites [0030](0030-wave3-motion-gates.md), [0072](0072-c099-cut-accepted-timing-controls-later.md), [0094](0094-c161-flagship-explainer-studio-rerun.md) and [0097](0097-c164-flagship-explainer-studio-rerun.md). It adds a whole-video check. It does not change a scene row, a gate or a recorded grade.

## Context

A whole-video report's only final-picture check was SSIM at 0.95 or more. SSIM averages the whole picture, so it passed a Flagship export whose Scene 005 drew one row over another (0.9656, decision 0094), and C157 and C158 did not catch it. The comparison that did catch it was a script outside the repository, with one video's frame numbers typed into it.

## Decision

1. **A whole-video report adds a `final-ink` check beside the SSIM check.** It compares the same final frame of each scene with that scene's still, both at 1920×1080.
2. **A pixel is ink when its luma is under 128.** It is missing when it is ink in the still with no ink in the frame within 4 px, and extra when the reverse.
3. **A scene fails with more than 100 missing pixels or more than 100 extra pixels.** The message names each failing scene with both counts, and the report's JSON keeps both counts for every scene with a still.
4. **Unchanged.** The SSIM check and its 0.95 gate, the scene rows, the reference block, and every run without `--whole-video`. A scene with no still is named by the stills check, not by this one.

## Consequences

- A whole-video run can now fail on a picture that passes SSIM.
- A mark of 100 pixels or fewer at 1920×1080 can be missing or extra and still pass.
- Colour is not compared. A colour change shows only when it takes a pixel across the ink threshold.
- The Brightwell cut accepted in decision 0072 would fail this check on scene 006: the water drop by the tap ends as a light-blue outline, without the dark blue and inner fill of its still. The cut stays accepted, and no earlier report is rescored.

## Readings behind the limit

Missing / extra pixels, measured on 2026-12-14 on saved exports with the report's luma formula:

| Export | Reading |
| --- | --- |
| C161 Flagship, Scene 005 (overlapping rows) | 18,252 / 11,100 |
| C162 and C164 Flagship, all six scenes | 0 / 7 or less |
| C099 Brightwell, scene 006 | 748 / 6 |
| C099 Brightwell, the other seven scenes | 4 / 43 or less |
