# 0058. Propose the fewest wipes a too-dense scene needs

Status: accepted

Date: 2026-11-22

PRD sections affected: AN-04; cites decisions [0031](0031-object-reveal-without-pen.md), [0047](0047-propose-scene-cues-and-object-words-from-the-narration.md), [0051](0051-dense-scene-fit-drawing-share.md), [0054](0054-c077-week1-rerun-result.md), and [0057](0057-dense-scene-lift-options.md). It does **not** change the paced-fit rule, the 80% drawing share, or decision [0055](0055-c080-clear-006-007-rows.md).

## Context

When the paced fit refuses a scene as `duration.too-dense`, produce stops. C070 and C077 each needed an out-of-repo probe to find which layers to wipe, then a plan change (decisions [0049](0049-c070-week1-full-production-result.md) and [0054](0054-c077-week1-rerun-result.md)). Decision [0057](0057-dense-scene-lift-options.md) left the lift rules alone and noted that only eight of plan v3's density wipes are required under today's 80% cap; C084 may propose those eight.

## Decision

1. **Only on `duration.too-dense`.** A scene the paced fit accepts is not touched. The paced-fit rule itself is unchanged.
2. **Candidates** are the scene's layers that the plan leaves on the pen with no `reveal` set. A plan reveal always wins: wipe, fade, pop, and an explicit `"reveal": { "mode": "draw" }` are never proposed away (or proposed onto).
3. **Proposal** is the smallest set of candidates that fits when each is wiped left to right with the default wipe. Ties break in this order: (1) sets that keep every `character: true` layer drawn; (2) the set that leaves the most line on the pen; (3) the lowest draw numbers (numeric prefixes of layer names).
4. **Search** is exhaustive up to 12 candidates in a scene. More than 12 is refused with the count. When no set fits, even with every candidate wiped, the scene is refused and the message names the scene. Nothing is exported in either case.
5. **What is written.** `proposal.json` records each scene's proposed density wipes as `"setBy": "rule"`, with need and available seconds before and after. The run log lists the same wipes. The run then continues to export and report.
6. **Docs.** `docs/pilot/production-plan.md` describes the rule and how a plan overrides it.

## Consequences

- A dense Week 1 plan no longer needs a hand-picked wipe list to get past `fit`; produce proposes the fewest and carries on.
- C065 and C067 regression plans stay byte-identical when every scene already fits (no density block is written).
- Fade, pop, wipe direction, wipe duration, hand-height clears, and the 80% cap stay out of this rule.

## Not verified

- End-to-end Pass of Week 1 under the fewest-eight set with Wave 3 layers returned to the pen. That is C085.
