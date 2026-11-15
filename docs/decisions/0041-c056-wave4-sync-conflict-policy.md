# 0041. Resolve the Wave 4 sync conflict policy

Status: accepted

Date: 2026-11-15

PRD sections affected: TL-04, AN-06

This decision uses the C055 stop evidence in [PR #117](https://github.com/GHolmesDesigns/animation-studio/pull/117). C055 remains Fail until a selected policy is recorded and its required follow-up work is complete. Decision 0037's Wave 3 Pass remains separate.

## Context

The C055 candidate table contains 24 gated objects. Twelve nearest-word starts are more than the existing 15-frame window from their approved starts:

| Scene | Objects outside 15 frames | Word-start gaps |
| --- | --- | --- |
| 003 | `02-head`, `04-torso`, `10-chair-desk`, `07-laptop` | +39, +28, +26, +21 |
| 004 | `01-head` | +23 |
| 005 | `01-head`, `02-arms-mug`, `10-chair`, `03-torso`, `11-laptop`, `12-desk`, `13-desk-cards` | +34, +34, +32, +31, +28, +24, +22 |

The other twelve candidate starts are within 15 frames. The full word, frame, approved-start, and gap table is in the C055 scorecard section in PR #117.

The C055 first-cut run also stopped on two scheduling conflicts:

- `02-head` and `04-torso` both map to `The` at frame 143. The paced fit cannot preserve their sequential order because the head needs 1.01 seconds before the torso's same-frame anchor (`anchor.too-short`).
- `20-whiteboard` in scene 004 maps to `worked.` at frame 676. Its current wipe ends 0.04 seconds beyond the first cut's scene window, so C053 refuses the anchor (`anchor.past-window`).

No C055 re-export or object-start report exists. These are candidate anchor gaps, not measured post-anchor starts.

## Decision

The owner approved **1B, 2A, and 3A** on 2026-11-15.

### Approved-start gate versus word start

- **A — Keep the existing gate authoritative.** Keep the 15-frame gate against approved visual starts. The twelve rows above remain Fail when anchored to their nearest words.
- **B — Make the word start authoritative (approved).** Compare actual starts with the selected word start using the existing 15-frame tolerance. Report actual-start drift from approved visual starts separately. Implemented by [C057](https://github.com/GHolmesDesigns/animation-studio/issues/120).

### Objects tied to one word

- **A — Allow a shared start (approved).** Tied objects may begin together on the same word frame, with deterministic path ordering. Implemented by [C058](https://github.com/GHolmesDesigns/animation-studio/issues/121).
- **B — Keep sequential object completion.** Preserve the current order constraint; if the next word anchor leaves no time to complete the preceding object, keep the row Fail and report the conflict.

### Scene-window boundary

- **A — Fit inside the window when motion gates allow (approved).** Shorten the anchored object's draw duration only as much as needed, then require the existing motion and SSIM gates to pass. Implemented by [C058](https://github.com/GHolmesDesigns/animation-studio/issues/121).
- **B — Keep the current duration.** If the exact word anchor makes the reveal overrun the scene, leave the row Fail. Do not shift the scene cue or word anchor.

The implementation work is tracked separately: [C057](https://github.com/GHolmesDesigns/animation-studio/issues/120) covers word-anchor scoring and approved-start drift reporting; [C058](https://github.com/GHolmesDesigns/animation-studio/issues/121) covers same-word co-starts and scene-window fitting.

## Consequences

- This decision does not change the C055 Fail result, C050's approved-start data, or the Wave 3 Pass.
- The accepted policy preserves the numeric 15-frame threshold but changes its comparison target to the selected word start.
- The decision does not make C055 pass; re-scoring and any new motion evidence remain follow-up work.
- C055 must not be re-run under a different rule before that approval is recorded.
