# 0023. Owner partial-pass on C024 pen with production contours; full export still required

Status: accepted

Date: 2026-11-11

PRD sections affected: 10.4, AN-01, FR-AN-3; follows decisions 0021 and 0022

## Context

Decision 0022 recorded an owner **Fail** for the C024 pen on `prepared_art_first_cut`: that cut still draws fixture boxes, so the pen could not be judged on real scene 005 contours.

A separate review cut was then built from approved production contours (C019 lineage) for scene 005 — local project `c024_pen_review_005` (~580 paths, ~14,865 frames). On 2026-11-11 the owner (Garnie Holmes) watched in-progress studio preview / encode of that cut. The full narrated MP4 did not finish (encode was cancelled mid-run). On the frames that did render, the owner reported that **the pen drew contours**.

## Decision

1. **C024 owner visual evidence on the production-contour cut is a `Partial pass`.** The pen follows real scene 005 contours (not fixture boxes). This is progress past decision 0022’s Fail on the box cut.
2. **It is not a `Pass`.** A Pass requires a finished reviewable export (or an equivalent complete scrub of the full cut) that the owner watches end-to-end. That full render is still outstanding.
3. **Decision 0022 stays on record** for the `prepared_art_first_cut` Fail. Decision 0021 (pen compositor) remains accepted.
4. **Do not re-score the pilot scorecard visual rows as Pass from this incomplete watch.** Source fidelity, path direction, path and pass order, pen lifts, and overlapping artwork stay **Fail** on the C021 / 0022 evidence until the owner scores a finished production-contour export. Record this partial result in the pen-lifts evidence notes.
5. **Next step for clearing the gate:** complete a full export of the production-contour review cut (C030 cancel/progress helps on long encodes), then owner-watch that MP4 and score Pass or Fail with notes.

## Consequences

- Automated C024 gates remain green; owner-run evidence is now Partial pass (incomplete), not Fail-on-boxes and not Pass.
- Shipping only a production pen sprite still does not clear the pilot quality rows without that finished export review.
- Long encodes that cannot finish block the Pass; export progress and cancel (C030) are operational support for that review, not a substitute for it.
