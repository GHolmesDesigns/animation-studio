# 0048. Start a closing scene with no words by rule

Status: accepted

Date: 2026-11-20

PRD sections affected: TL-04

The owner put scene 007 in the Week 1 video on 2026-11-20 ("Include it"). It has no narration of its own, so the owner chose a rule for its start over a cue set by hand ("Card a no-words rule"), and approved card C071 ([#150](https://github.com/GHolmesDesigns/animation-studio/issues/150)), which states the rule below ("File it"). C071 built it into the produce command's `propose` step ([production-plan.md](../pilot/production-plan.md)).

It extends [0047](0047-propose-scene-cues-and-object-words-from-the-narration.md) and changes none of it: every scene with narration is placed exactly as before.

## Context

Decision 0047 places a scene from its opening phrase. Scene 007 has no phrase to give: in the full Week 1 narration (C063), scene 006's two sentences run from word 108 ("A prototype proves the idea works.", 56.72 s) to word 124 ("…prove you can run on it.", ending 63.32 s, frame 1899.6). After that only music plays, until the narration ends at 71.866667 s (frame 2156).

Before this decision, a plan could give such a scene only `cueTicks`, a cue set by hand. C070 ([#143](https://github.com/GHolmesDesigns/animation-studio/issues/143)), the full Week 1 run, does not allow one: it measures the workflow with no hand-set timing.

Two rule-based starts were considered:
- **Part of the previous scene's narration.** Giving 007 scene 006's second sentence would start it by cue E at frame 1794. Scene 006 would keep only 3.6 s (1686–1794), and its whiteboard ("works / runs") would be split from the sentence it shows.
- **After the last spoken word.** The scene starts where the narration's last spoken word ends, frame 1899. Scene 006 keeps both its sentences (1686–1899, 7.1 s), and 007 has the music after them (1899–2156, 8.6 s).

## Decision

1. **The plan says it.** `"phrase": null` on a scene says it has no words of its own. It is the scene's one cue form, in place of `phrase`, `cueWord` or `cueTicks`. A scene that gives none of them is still refused, so a forgotten phrase never becomes a scene with no words.
2. **Only last.** Only the plan's last scene can have `"phrase": null`, and never the first scene, which starts at 0. Anywhere else the plan is refused before anything runs (`plan.no-words-position`).
3. **The start.** The scene starts where the narration's last spoken word ends, skipping markers such as `[MUSIC]`, rounded down to a whole frame. This is cue E's "never before the previous spoken word ends", with no opening word to lead. The proposal marks it as set by the rule (`step: "after-narration"`), not by hand.
4. **Refusals**, at the `propose` step, before any cue is set:
   - the start is at or before the previous scene's cue, for example after a later `cueTicks` (`cue.no-words-order`);
   - the last word ends at or after the narration's end, so no time is left (`cue.no-words-no-time`);
   - the narration has no spoken word (`cue.no-words-no-speech`).
5. **Its objects are untied.** With no opening word, every object without a `word` in the plan is untied, and the proposal says why. A `word` set in the plan is used as written.

## Consequences

- With the full Week 1 words, phrases for 001–006 and `"phrase": null` for 007 give cues 0 / 402 / 738 / 1095 / 1415 / 1686 / 1899, none set by hand. The first six are unchanged.
- The fit and the report are unchanged. The scene is fitted, like any last scene, into the window from its cue to the narration's end. The motion report grades it like any scene with no word anchors: the Wave 3 pacing rows gate, because decision 0045's report-only rows apply only to anchored scenes. Week 1's scene 007 has no sync targets, so none of its objects is graded against a word.
- Scene 006 has no hold after its last word: the page clears as the word ends. This is the same as cue E whenever a pause is shorter than 0.5 s.
- A scene with no words anywhere but last (a title before the narration starts, an interlude between narrated scenes) is not covered. It is refused, and needs its own decision.
