# 0102. Grade motion reports at supported frame sizes

Status: accepted (C170, issue #358)

Date: 2026-12-14

PRD sections affected: 4.A, 16.1, 16.3

Cites [0098](0098-final-frame-ink-check.md), [0100](0100-wave20-frame-sizes-and-sound.md) and [0101](0101-export-follows-the-project-frame-size.md). It does not change the PRD or earlier grades.

## Context

The whole-video final-frame checks scaled every export and still to 1920×1080. This distorts 5:4 images and makes pixel-count tolerances depend on the resize.

## Decision

1. **Compare at the export's own dimensions.** Final-frame SSIM and final ink use the decoded video's width and height. At 5:4, the approved still must have those same dimensions; a different size is named as a failed still and is not resized for either check. The existing 16:9 still-scaling behavior remains intact.
2. **Grade only 16:9 and 5:4.** Other frame shapes report that they are not graded and receive no overall Pass. This applies to scene summaries and whole-video results.
3. **Keep every existing limit.** SSIM remains 0.95; the SSIM cell remains 8×8 pixels; ink remains luma below 128, a 4-pixel Chebyshev tolerance, and at most 100 missing or extra pixels. These values are applied directly at native output resolution. The 100-pixel allowance is an absolute count, not a percentage of image area.
4. **The approved-video reference remains read-only.** It uses its own decoded dimensions and the existing still-matching rules. It does not set the production result.
5. **16:9 output stays byte-identical.** The existing C164 report is the regression fixture; this change does not rescore or edit earlier report artifacts.

## Consequences

- A 5:4 final frame is checked against a 1350×1080 still without stretching.
- Pixel-count boundaries remain unchanged at 5:4 even though the frame is narrower than 16:9.
- 9:16, 4:5 and 1:1 reports do not claim an overall grade.
