# 0084. Grade a matched closing scene against the approved hand height

Status: accepted

Date: 2026-12-08

PRD sections affected: 16.3, AN-04

Cites [0053](0053-whole-video-hand-height-band.md), [0081](0081-closing-end-card-hand-height.md) and [0083](0083-reference-matching-with-paper-and-placement.md). It refines decision 0053 for a matched closing scene. It does not rewrite decisions 0053 or 0070–0072.

## Context

Decision 0081 records the owner's choice to grade the production's closing scene against its approved match, within ±12 percentage points. The report already matches reference segments to production scene stills and records hand-height baselines. The approved video remains read only; its value may define a production gate, but the reference never receives a result.

## Decision

1. **Only the final production scene of a whole-video report can use this band.** Its approved reference scene must be uniquely matched to the same scene still, with a finite median hand-height share. Earlier scenes keep decision 0053's 43–66% band.
2. **The hand-height band is inclusive.** Center it on the matched reference scene's median hand-height share, extending 0.12 (12 percentage points) below and above it. Bound the lower edge at 0 and the upper edge at 1.
3. **If the reference value cannot be used, keep the existing gate.** Missing reference input, an unmatched or multiply matched closing still, or a missing/non-finite reference hand-height value leaves the final scene on decision 0053's 43–66% whole-video band. Reports that are not whole-video keep 45–65%.
4. **Explain the selected band in the production's gate row.** Show the matched approved hand-height value and the selected bounds. The reference block remains baseline-only and ungraded.

## Consequences

- With the approved Brightwell closing value 58.0556%, the band's edges are 46.0556% and 70.0556%. C099's 69.4444% hand-height row falls inside it.
- Decision 0053 continues to govern every other scene and every whole-video closing scene without a usable approved match. Decision 0034's hand-file intake band is unchanged.
- Decisions 0070, 0071 and 0072 keep their recorded Pass, Fail and acceptance. This rule does not retroactively rescore those reports.

## Not verified

- How the C099 closing scene looks in motion. This decision defines a grading rule and does not change or re-export that cut.
