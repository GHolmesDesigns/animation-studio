# 0087. Hide hand-coloured pixels from an object-start measure only when a hand is on screen

Status: accepted

Date: 2026-12-08

PRD sections affected: 16.3

Cites [0041](0041-c056-wave4-sync-conflict-policy.md), [0045](0045-wave4-pen-waits-and-narration-pacing-reported.md) and [0085](0085-c146-flagship-explainer-studio-production.md). It refines how the object-start measure hides a hand. It changes no skin colour range, no threshold, no gate and no artwork. Decision 0085 stays Fail as recorded.

## Context

The motion report hides hand-coloured pixels before it measures an object's reveal, and widens that mask by 6 pixels so a hand's soft edge cannot count as ink. In decision 0085's export, scene 004's `45-check` is a small yellow check mark on screen from frame 825, with 97.5% of its measured pixels revealed there. Its pale yellow edge pixels (about RGB 224, 208, 128) fall in the skin range. At frame 900, 67 such pixels grow to 4,491 once the margin is added. That covers all 160 of the mark's measured pixels in every frame, so the row never got a start and failed with "no video start". No hand is on screen at any point in that cut.

## Decision

The object-start measure hides hand pixels only in a frame that contains a hand-sized area. That is the test the hand measures already use: the largest connected skin blob (before the margin) must reach `HAND_MIN_AREA_SHARE` of the frame. A frame without one is measured with no hand mask. A frame with one is measured with the same mask as before, margin included.

## Consequences

- A small skin-coloured drawing is measured by its own pixels and can get a start.
- A drawing covered by a hand still cannot take an early start from the hand's pixels, because those frames are masked exactly as before.
- The skin range, the hand-on-screen and hand-height measures, the 15-frame gate (0041) and the pen-wait rule (0045) are unchanged.
- Any other row whose frames hold no hand-sized area but did have scattered skin-coloured pixels can now read differently. The pull request lists every value that moved on the C146 export and the Brightwell C099 report.
- Decision 0085 is not re-graded. A later re-run of the Flagship Explainer is a separate card.
