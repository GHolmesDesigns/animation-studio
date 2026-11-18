# 0042. A later anchored object waits for the pen

Status: accepted

Date: 2026-11-17

PRD sections affected: TL-04, AN-06

Note (2026-11-17): owner answer 1 below ("a late start counts as a miss") is reversed by [0045](0045-wave4-pen-waits-and-narration-pacing-reported.md). A late start now counts as a miss only when the pen was free at the word; a wait for the pen is listed and is not a miss. Answers 2, 3 and 4 and decision items 1 to 6 stand.

The owner chose this rule in chat on 2026-11-15. This record writes it down so the work card can be built from it. The owner answered the four points below on 2026-11-17, each as the default stated here, so the record is accepted.

It builds on [0041](0041-c056-wave4-sync-conflict-policy.md) (the word start is the gate target, tied objects may share a word start, reveals shorten to fit their scene window), [0031](0031-object-reveal-without-pen.md) (one pen, drawing one stroke at a time; a second pen is out of scope) and [0024](0024-object-draw-duration.md) (the paced fit, its pace ceiling, its lift floors and its refusals). It does not change the C055 Fail result in [PR #117](https://github.com/GHolmesDesigns/animation-studio/pull/117) or the Wave 3 Pass.

## Context

Decision 0041 let objects tied to the same word start together. [C058](https://github.com/GHolmesDesigns/animation-studio/pull/123) implements that as one run: the first object starts on the word and the pen draws the others right after it, in path order. That removes the refusal between objects on one word. It does not remove the refusal between two different words. The paced fit still stops with `anchor.too-short` when the pen cannot finish the earlier objects before the next anchored word arrives (decision 0024, C053 §4).

C055's recorded numbers point at two scenes where that will happen:

- **Scene 003.** `02-head` alone needs 1.01 s. The next drawn anchor, `05-arms-hands` on `work` at frame 161, is 18 frames (0.6 s) after `The` at frame 143, where four objects are tied. The head alone leaves the pen busy about 12 frames past the arms' word (1.01 s is about 30 frames, minus 18). The other objects tied to `The` come earlier in cue order and add to that.
- **Scene 004.** `04-legs` on `built` at frame 438 is 20 frames after `So` at frame 418, where three drawn objects are tied.

This was inferred from C055's recorded numbers and from the C058 builder's note. The fit has not been run on these anchors, so how late each object would actually start is not measured. Scene 005 (seven objects on `The`) has not been evaluated either.

## Decision

The owner chose that a later object waits for the pen.

1. **Wait for the pen.** When a drawn object is tied to a word and the single pen is still drawing earlier objects, that object starts when the pen is free: after the earlier object's last stroke ends, plus the lift to this object's first stroke under the existing lift floors (decision 0024 and decision 0031, C048). It never starts before its word. The paced fit no longer refuses with `anchor.too-short` for this reason.
2. **The lateness is reported.** Every drawn object that starts after its word is listed with its word, how late it starts, and which object held the pen. Nothing is rounded away or hidden.
3. **Order holds.** Objects keep their cue order. A wait pushes later anchored objects later too, and each is reported against its own word. Same-word starts from C058 keep their behaviour; their delay is reported the same way.
4. **Same drawing speed.** A waited object draws at the pace it would have had. The pace ceiling, lift floors, fill cap, zero-time rules, the 30–65% pen-down band and the 2 s hold are unchanged.
5. **When the fit still refuses.** If starting when the pen is free leaves the object no room to finish inside the scene window, or breaks the pen-down band or the 2 s hold, the fit is refused and nothing moves. The message names the object, how late it would start and the limit it hits. The existing `anchor.order` and word-before-scene-cue refusals stay.
6. **Reveals.** A wipe, fade or pop does not take a turn at the pen (decision 0031, C054). It starts on its word and is never held back by a waiting drawn object.

### What the owner did not choose

- Drawing the earlier object faster. It would loosen the pen-speed ceiling, so it was rejected.
- Moving the anchor to a different word. It is ruled out for the C055 re-run.
- Two pens, or two objects drawn at the same moment. Decision 0031 keeps them out of scope, and the owner did not pick them.

## Owner answers (2026-11-17)

The owner accepted all four defaults below in chat: a late start counts as a miss, the report lists each wait as described, nothing else moves, and there is no cap on waiting.

1. **Does a late start still count against the 15-frame word gate?** Answer: **yes**. C057 scores each start against its word at 15 frames (0.5 s). A waited object that starts more than 15 frames after its word reads Fail, and the report says it was late because the pen was busy. This is what the owner was told ("may count as a miss"). The rule lets the fit run to the end instead of refusing; it does not make a late row pass. Scoring waited objects against a separate tolerance, or reporting the wait but not counting it, would each change what the gate measures. The C055 scorecard says the tolerance must not change to clear this result, so either needs the owner's explicit words.
2. **What the report shows for a waited object.** Answer: confirmed as written here. For each one, the word (its number and text), when the word starts, when the object actually starts, the wait (frames, seconds and project ticks), and the object that held the pen. The fit result carries this, the fit script prints it and marks waits over 15 frames, and C055's scorecard copies it beside the affected row. The motion report and the project file do not change, so there is no schema change.
3. **Nothing else moves.** Answer: confirmed. No anchor moves, no scene cue or scene window moves, and no threshold changes: not the 15-frame tolerance, the 5,700 px/s pace ceiling, the lift floors, the 30–65% band, the 2 s hold, or the motion, path and SSIM gates.
4. **Is there a cap on waiting?** Answer: **no separate cap**. The scene window, the pen-down band and the 2 s hold are the only limits. A cap (for example, refuse any wait longer than a number of seconds) would be a new number for the owner to pick.

## Consequences

- This decision does not change the C055 Fail result, C050's approved-start data, any anchor table or the Wave 3 Pass.
- The work is card [C059](https://github.com/GHolmesDesigns/animation-studio/issues/124). It builds on C057 and C058, so it starts after both merge. C055 is re-run after C059, under decisions 0041 and 0042.
- A waited object appears later in the video than its word. Whether that row passes is decided by the 15-frame word gate (answer 1), not by this rule: a wait longer than 15 frames reads Fail.
- The owner's answers matched the defaults, so C059 follows this record as written.
