# 0047. Propose scene cues and object words from the narration

Status: accepted

Date: 2026-11-18

PRD sections affected: TL-04, AN-06

The owner chose these rules in chat on 2026-11-18, from the measured options of card C066 ([#139](https://github.com/GHolmesDesigns/animation-studio/issues/139)). They set how a new project gets each scene's cue and each object's narration word when no approved cut is there to copy them from. Card C067 ([#140](https://github.com/GHolmesDesigns/animation-studio/issues/140)) built them into the produce command (C065, `node scripts/produce.mjs`), which writes the proposal to `proposal.json` ([production-plan.md](../pilot/production-plan.md)).

It builds on [0041](0041-c056-wave4-sync-conflict-policy.md) (the word start is the gate target), [0042](0042-wave4-pen-busy-wait-rule.md) (a later object waits for the single pen) and [0045](0045-wave4-pen-waits-and-narration-pacing-reported.md) (pen waits and narration-timed pacing are reported, not graded). It changes none of them.

## Context

Wave 4 took every timing from the approved cut:
- the scene cues (frames 0 / 396 / 690) were the approved cut's;
- each of C055's 24 object words was "the word nearest the object's approved start".

A new project, such as the rest of Week 1 (Wave 5), has no approved cut, so both need a rule. C064 checked first that the transcriber's word start times are within the 15-frame gate of where speech starts. They are, so the rules can use them.

**The probe.** It is kept outside the repository, in `pilot-eval-c066/` (`probe-options.mjs`, `summarize.mjs`, `results.json`). It ran each option through the produce command on copies of scenes 003–005, using the excerpt's words. Each scene's opening word is the first word of its first sentence: word 1 "The" (frame 142.8), word 17 "So" (417.6) and word 41 "The" (753.6). Each scene's speech runs from its opening word to the last spoken word before the next scene's opening word: words 1–15, 17–39 and 41–59.

**Scene cues** (object words held at C055's):

| Option | Cues (frames) | Result |
| --- | --- | --- |
| A, the pause start: the end of the previous spoken word | 0 / 342 / 691 | The fit refuses scene 003: too dense in its 342-frame window |
| B, the middle of the pause | 71 / 379 / 722 | Refuses scene 003 (308 frames) |
| C, the opening word's start | 142 / 417 / 753 | Refuses scene 003 (275 frames) |
| D, the opening word, with the first scene at 0 | 0 / 417 / 753 | Fits, but there is no blank page between scenes. The motion report then borrows frame 0's blank page for scenes 004 and 005 and scores every object there as early (a report defect, see Consequences) |
| **E, 15 frames (0.5 s) before the opening word, never before the previous spoken word ends, with the first scene at 0** | **0 / 402 / 738** | Fits all three scenes. Each scene keeps a 10-frame blank page before drawing (402–412, 738–748), and the report finds it. 17 of 17 graded starts pass |

**Object words** (cues held at the approved frames, then paired with cue E):

| Option | Graded starts passing | Pen waits (longest) | Pacing rows that would fail, of 12 | Median distance from approved starts (frames; reference only) |
| --- | --- | --- | ---: | --- |
| As C055 (word nearest the approved start; not usable without an approved cut) | 17 of 17 | 7 (2.87 s) | 5 | 53 / 18 / 29.5 |
| 1, spread: in draw order, object *k* of *N* takes the scene's spoken word at position ⌊*k*·*M*/*N*⌋ | 19 of 19 | 5 (1.07 s) | 5 | 128 / 67.5 / 105 |
| 2, a spoken layer name first, then spread | the same as option 1: no layer name in scenes 003–005 is a spoken word | | | |
| 3, every object on the opening word | 17 of 17 | 7 (3.57 s) | 1 | 53 / 77 / 35 |
| Cue E with option 1 | 19 of 19 | 5 (1.07 s) | 4 | 128 / 67.5 / 105 |
| **Cue E with option 3** | **17 of 17** | **7 (3.57 s)** | **1** (scene 003's hold, 0.5 s) | **53 / 77 / 35** |

With cue E and option 3, scene 004's four pacing rows all reach their Wave 3 gates: drawing share 41%, hold 6.2 s, longest stall 0.4 s, hand on screen 99%. As C055 they read 93%, 0.1 s, 3.0 s and 50%. Scene 005 passes every row. Scene 003's hold, 0.5 s, still misses the 2 s gate. That row is report-only under 0045.

## Owner answers (2026-11-18)

The owner was asked three questions with the tables above, and chose the recommended answer each time.

1. **Scene cue rule:** "0.5 s before". Each scene starts 15 frames (0.5 s) before its opening word, never before the previous sentence ends, and the first scene starts at frame 0.
2. **Object word rule:** "Opening word". Every object takes the scene's opening word, and the single pen draws them in draw order as soon as it is free.
3. **The report defect** found by the probe: "Add it to C069".

## Decision

**1. Finding a scene's opening phrase.** A scene's `phrase` in the plan is matched against the project's narration words, in plan order:
- **Text.** Words and phrase are compared as normalised text: lower case, with every character other than a letter, a digit or an apostrophe removed. Transcriber markers such as `[MUSIC]` are skipped.
- **Length.** A phrase must have at least 3 words. A shorter one is refused, because it is too easy to match in the wrong place.
- **A match.** A phrase of *n* words matches at spoken word *i* when its first word equals word *i* exactly, and at least ⌈2*n*/3⌉ of its *n* words equal the spoken words *i* … *i*+*n*−1, position by position. This lets a few transcription errors through and still puts the cue on the real first word.
- **Where it looks.** Each scene searches only after the previous scene's opening word; the first scene searches from the start. The earliest match there wins.
- **No match.** If there is no match, the phrase is refused, with the three best-scoring positions listed by word index and text. That includes a phrase that only matches before the previous scene's opening word, which is listed as out of order.

The scene's **opening word** is the first word of its match. For a scene given `cueWord`, the opening word is that word. For a scene given `cueTicks`, it is the first spoken word that starts at or after the cue.

**2. Placing the scene cue (cue E).** The first scene in the plan starts at tick 0. Every later scene's cue is, in frames:

    cueFrame = floor(max(previousEndFrame, openingStartFrame − 15))

- `openingStartFrame` is the opening word's start, in frames.
- `previousEndFrame` is the end of the last spoken word before the opening word, in frames. When there is none, it is 0.

The cue is written in ticks, at 20 ticks per frame. A `cueWord` or `cueTicks` in the plan replaces this rule for that scene, and `cueTicks` stays marked "set by hand" (C065). On the excerpt this gives 0 / 402 / 738.

**3. Object words (option 3).** Every object in a scene without a `word` in the plan is anchored to the scene's opening word. This covers drawn objects and wipes, fades and pops alike. The single pen then draws them in the scene's draw order. Under decisions 0042 and 0045, each one after the first is a pen wait: it is listed with its wait, and it is not a miss.
- A `word` in the plan replaces the rule for that object.
- `"word": null` in the plan keeps the object untied to any word, as C055's scene 003 whiteboard and screen windows were.

**4. The proposal is shown before the fit.** It records, for each scene, the matched phrase, the opening word and the cue, with the rule step that set it. For each object it records the word and whether the rule or the plan set it. C067 decides the exact file (`proposal.json` in its card).

## What does not change

- The fit, its pace ceiling, its 30–65% band and its 2 s hold.
- The 15-frame sync gate and every Wave 3 threshold.
- Decision 0045's grading, and the reveal modes.
- The project schema.
- The C029, Wave 3 and C055 results (decisions 0029, 0037 and 0046).

The rules only choose what C055 chose by hand.

## Consequences

- **What option 3 means.** Only each scene's first object is really timed to a narration word. The rest draw one after another as the pen frees up, and are listed as pen waits. A drawing that should land on a particular word needs its `word` written in the plan. Nothing in 003–005 is named in the speech, so a name-matching rule would add nothing there. Whether that holds for Week 1's other scenes is seen in C070.
- **The 15-frame lead** is the sync gate's tolerance. The approved cut led its opening words by 22 and 64 frames, so cue E starts scenes 6 and 48 frames later than the approved cut did in 004 and 005.
- **The report defect goes to C069** ([#142](https://github.com/GHolmesDesigns/animation-studio/issues/142)). The motion report pairs each scene with the nearest blank page however far away it is, so a scene with no blank page of its own is measured from another scene's. Cue E always leaves a blank page, so the defect does not bite under this rule. A plan with hand-set cues still could, and C069 fixes it before Week 1 is scored.
- **C067** builds rules 1 to 4 into the produce command, and C070 uses them for Week 1.

## Not verified

- **Scenes outside 003–005.** These rules were measured on the three excerpt scenes only. Week 1's other scenes, their phrases and their speech are untested until C070.
- **A typed phrase.** The probe used the known opening words, not phrases typed from a script, so the matching rule has not met real transcription errors yet.
- **Cue D.** It was not scored past scene 003, because of the report defect.
- **Nobody has watched any probe cut.** The results are the motion report's.
