# 0083. Match reference drawings across paper and placement changes

Status: accepted

Date: 2026-12-08

PRD sections affected: none. This refines decision [0065](0065-reference-breaks-without-a-blank-page.md) and implements issue [#311](https://github.com/GHolmesDesigns/animation-studio/issues/311). It does not change the reference's read-only role (decision [0041](0041-c056-wave4-sync-conflict-policy.md)) or production measures and gates.

## Context

The Bulb & Board Flagship Explainer uses gray paper and places some drawings at a different size or position from the still rendered from its PSD. Pixel-position matching misses those scenes, while the fixed near-white ink threshold counts the gray paper as drawing. A small logo remains in the same video corner while the artwork moves.

## Decision

1. Normalize each reference frame and still against the median luma on the reference grid's outer 8 columns and 5 rows. This maps that image's paper to white and preserves mark contrast. The still is scored after a uniform scale from 0.5 to 1.75 and a horizontal and vertical translation up to 15% of the frame. Search uses a 60×34 grid and refines to 0.05 scale and offset steps.
2. Count reference ink below `min(245, paper luma - 12)` after excluding the existing hand mask. This paper-relative rule applies only to reference baselines. Production frame measures and gates keep the existing threshold.
3. A candidate still is eligible only when registered ink overlap is at least 0.12 and its overlap leads the runner-up by at least 0.05. Registered overlap selects the still; similarity gain remains in the report as context. A still that matches more than one segment remains listed and unused. A segment with no clear match stays listed and unmatched.
4. Do not mask the corner logo or infer scene order. Aggregate registered similarity tolerates the small fixed mark, and ambiguous pictures remain unused. Record all thresholds and search bounds in the reference rule block.
5. For a picture-change segment, infer when the incoming picture reaches steady state. Exclude only the transition frames before the 10-frame steady-confirmation window from its baseline; a hard cut therefore excludes no frames. This keeps the previous scene's finished picture from setting the next scene's drawing-coverage denominator, while the reported segment start remains the first frame of the wipe.

## Consequences

- The reference can match drawings whose placement and uniform scale differ within the recorded bounds, with paper color normalized per image.
- Gray paper no longer counts wholesale as reference ink. The approved cut remains read only and cannot affect production pass/fail.
- Non-uniform distortion, rotations, larger shifts, and changes beyond the bounds can still yield an unmatched segment.

## Not verified

- The Flagship and Brightwell read-only comparisons are recorded in the issue #311 pull request.
