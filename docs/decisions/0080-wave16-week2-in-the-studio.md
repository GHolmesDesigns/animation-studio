# 0080. Wave 16 produces Week 2 of The Spine in the studio

Status: proposed (points 3 and 4, and point 5's Week 2 wording, superseded by 0082)

Date: 2026-12-07

PRD sections affected: 15, 16, 16.3; cites [0002](0002-measure-revision-before-full-production.md), [0030](0030-automated-motion-gates.md), [0076](0076-wave12-compose-writes.md), [0077](0077-wave13-artwork-and-narration.md), [0078](0078-wave14-undo-every-studio-edit.md), and [0079](0079-wave15-layer-transforms.md). It does not edit them or the PRD.

## Context

Waves 12–15 put Compose writes, artwork and narration, undo, and layer transforms on the local studio (decisions 0076, 0077, 0078, and 0079). Cuts so far have been made with `produce`. Wave 16 is the first real production made in the studio rather than with `produce`: Week 2 of The Spine. On the way it also covers two Brightwell report items: a still lookup, and the owner's choice on a closing end card's hand height.

Week 2 has no approved cut, so the result is graded against its 7 stills and the existing gates. There are no reference starts.

The Wave 16 milestone already exists on GitHub as "Wave 16 - Produce Week 2 of The Spine in the studio" (milestone 16). Its description names this decision. It holds C142–C146 (issues #279–#283). This record links that milestone; it does not create a second one.

## Decision

1. **A still lookup that works for any project's file names.** The motion report finds each scene's still from that project's own file names. This record puts that lookup in the wave. It does not change the lookup.
2. **The owner's choice on grading a closing end card's hand height.** The wave records the owner's choice. This record does not choose an option, and it does not state a measurement or a grade.
3. **The owner's Week 2 PSD and narration.** Week 2's layered artwork and narration are prepared for the studio. This record does not name files, hashes, or minutes.
4. **A full Week 2 production through the studio.** The video is made in the studio and graded by the motion report (decision 0030), with hands-on time recorded (decision 0002). Week 2 has no approved cut, so the grade uses its 7 stills and the existing gates. There are no reference starts. This record does not state a grade or a time.
5. **What stays out.** Weeks 3 and 4. Delivering Week 2.

## Consequences

- Milestone 16, "Wave 16 - Produce Week 2 of The Spine in the studio", is the milestone for this decision. It already lists C142–C146.
- C142 records this scope. C143 makes the still lookup work for any project's file names. C144 records the owner's choice on grading a closing end card's hand height. C145 prepares the owner's Week 2 PSD and narration. C146 produces Week 2 in the studio and records the motion-report grade and hands-on time. Dependency order: C143 and C144 after C142, and they can run at once; C145 after C142 and after C123's PSD import; C146 after C143, C144, and C145, and after Waves 13–15 are merged.

## Not verified

- Whether Bulb & Board would accept the C099 cut.
