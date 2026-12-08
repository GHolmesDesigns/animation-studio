# 0082. Wave 16 produces the Bulb & Board Flagship Explainer instead of Week 2

Status: accepted (the owner dropped Week 2 on 2026-12-07 and approved this re-plan on 2026-12-08)

Date: 2026-12-08

PRD sections affected: 15, 16, 16.3; replaces points 3 and 4 of [0080](0080-wave16-week2-in-the-studio.md) and the Week 2 wording in its point 5. Cites [0002](0002-measure-revision-before-full-production.md), [0030](0030-automated-motion-gates.md), [0041](0041-c056-wave4-sync-conflict-policy.md), [0053](0053-whole-video-hand-height-band.md) and [0065](0065-reference-breaks-without-a-blank-page.md). It edits none of them apart from 0080's status line, and it does not edit the PRD.

Decision number 0081 is taken by C144's open pull request.

## Context

Decision 0080 made Week 2 of The Spine the first real production in the studio. Week 2 had no layered PSD, no narration and no approved cut. The owner is not making it, and pointed to a Bulb & Board video that the studio's result can be compared with.

That video is the Flagship Explainer: six scenes, 1920×1080 at 30 fps, 1,774 frames, SHA-256 `fa9aaa1b073dec0fe1de9d7fc789742cd7f734240dedebc53fc94c8be4dbf66f`. Its layered PSD and voiceover clips already exist.

A read-only trial on 2026-12-08 ran it as the motion report's reference, with stills rendered from its PSD. The report found the six scenes in order and an outro, but tied only scenes 001, 005 and 006 to their stills. Drawings in 002, 003 and 004 sit at a different place or size in the finished video. Its gray paper also counts as ink, which makes the baseline drawing and hand measures unusable.

## Decision

1. **The inputs are the Flagship Explainer's own files.** Its PSD, stills rendered from that PSD, and a narration WAV joined from its six voiceover clips. The owner makes no new files. This replaces 0080's point 3.
2. **The production is the Flagship Explainer, made in the studio.** It is graded by the motion report against those stills and the existing gates (decision 0030), with hands-on time recorded (decision 0002). This replaces 0080's point 4.
3. **The finished video is the reference.** It is compared beside the studio's result with `--reference`. It is read only and never sets a result (decision 0041).
4. **The reference block has to handle this video first.** The wave gains one card that makes it match moved or resized drawings and measure against gray paper. The production's own measures and gates do not change.
5. **The end-card choice no longer holds up the production.** 0080's point 2 stays open. Until the owner chooses, the 43–66% hand-height band (decision 0053) applies to every scene, including the closing one.
6. **What stays out.** Weeks 2, 3 and 4 of The Spine. Publishing the studio's version or replacing the finished video. Reproducing its paper, corner logo, hand-swipe transitions or music.

## Consequences

- Milestone 16 is renamed "Wave 16 - Produce the Bulb & Board Flagship Explainer in the studio".
- C145 prepares the inputs, C148 fixes the reference block, and C146 produces the video. C145 and C148 can run at once; C146 follows both.
- C145's Week 2 pull request is closed unmerged.
- C142 and C143 stay as merged. C143's still lookup is used by C146.

## Not verified

- That the six voiceover clips say what the finished video says. Only clip 04 has been compared; C145 checks the rest.
- How the studio's version will grade.
