# 0041. Resolve the Wave 4 sync conflict policy

Status: proposed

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

The owner must select one option in each section in the pull request. Until then, this decision remains proposed and the C055 result remains Fail.

### Approved-start gate versus word start

- **A — Keep the existing gate authoritative.** Keep the 15-frame gate against approved visual starts. The twelve rows above remain Fail when anchored to their nearest words.
- **B — Make the word start authoritative.** Compare actual starts with the selected word start and report drift from approved visual starts separately. This changes the gate target and needs a follow-up implementation card for the report and acceptance rules.

### Objects tied to one word

- **A — Allow a shared start.** Tied objects may begin together on the same word frame, with deterministic path ordering. A follow-up implementation card is required to support and verify the schedule.
- **B — Keep sequential object completion.** Preserve the current order constraint; if the next word anchor leaves no time to complete the preceding object, keep the row Fail and report the conflict.

### Scene-window boundary

- **A — Fit inside the window when motion gates allow.** Shorten the anchored object's draw duration only as much as needed, then require the existing motion and SSIM gates to pass. A follow-up implementation card is required if current fit tools cannot do this.
- **B — Keep the current duration.** If the exact word anchor makes the reveal overrun the scene, leave the row Fail. Do not shift the scene cue or word anchor.

The owner records the selected option for each section in the pull-request review. Any required implementation or threshold change gets its own linked card before the policy is marked accepted.

## Consequences

- This decision does not change the C055 Fail result, C050's approved-start data, or the Wave 3 Pass.
- No policy is accepted until the owner selects all three options and the required follow-up cards are linked.
- C055 must not be re-run under a different rule before that approval is recorded.
