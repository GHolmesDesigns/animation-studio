# 0089. Time to narration keeps the words a person picked

Status: accepted

Date: 2026-12-08

PRD sections affected: AN-01, AN-03, CE-06; amends the overwrite rule C129 added to decision [0077](0077-wave13-artwork-and-narration.md) and cites [0047](0047-propose-scene-cues-and-object-words-from-the-narration.md) and [0085](0085-c146-flagship-explainer-studio-production.md). It does not edit them or the PRD.

## Context

Decision 0077 (C129) put Time to narration in the studio. Before it fits a scene it resets every drawing's word to the scene's opening word, as decision 0047's rule says for a drawing with no word in the plan. A word picked for a drawing in Animate was saved as a tie, but the next timing replaced it, so a pick never moved anything. In C146 all five of scene 004's drawings ran from "Choose", and the scene then held still for 15 seconds (decision 0085).

`produce` already reads a word written for an object in its plan and uses it as written (decision 0047). The studio had no way to say that a tie came from a person.

## Decision

1. **The project records picks.** An object cue in the project document may carry `anchorPicked: true` beside its `anchor`. It is present only on a tied object whose word a person chose. A tie set by the rule carries no mark. This is a schema change: `schemaVersion` goes from 7 to 8. The forward migration changes only the version. Every tie in a migrated project has no mark, so it counts as set by the rule and the project is timed as it was.
2. **A pick is made by saving a word anchor** in Animate (`POST /timing/object-anchor`). That route marks the tie as picked. Time to narration sets ties with the rule and never marks them.
3. **Time to narration keeps picks.** It reads each picked word as a `produce` plan's `word` is read: the word is used as written and the proposal marks it `plan`. Animate shows `plan` as "picked". Drawings with no pick take the scene's opening word as before (decision 0047 is unchanged). The marked tie is written again by the timing, so a re-time and a reopen give the same picks and the same starts.
4. **Clearing a pick** clears the tie and its mark. The next timing gives that drawing the scene's opening word, and the other picks stay. If the opening word would start a drawing before a drawing picked earlier in the draw order, the fit refuses with `anchor.order`, as it does for any such pair of ties.
5. **Replacing the words or the narration** clears every tie and every mark, as it cleared ties (decision 0038).
6. **What Animate says.** After a pick it says the drawing moves the next time the project is timed to narration. The results table marks each object word "picked" or "rule". A picked word is no longer in the list of overwritten values, because timing no longer overwrites it. Hand-set starts and durations are still overwritten and still listed.
7. **A pick that no longer fits its scene** is refused with the existing codes (`anchor.before-cue`, `anchor.after-window`, `anchor.past-window` and the fit's own refusals). The message names the scene and the drawing and says the word was picked. Nothing is saved, so the project folder is unchanged.
8. **Undo and redo** cover a pick and the timing that kept it, as they cover other timing edits (decision 0078).

## Consequences

- A project saved at schema 8 does not open in a studio that reads schema 7.
- `produce` is unchanged: its plan words are not marked.
- A hand-set start or duration is still replaced by Time to narration. Keeping them is out of scope, as is choosing words automatically from layer names and moving a drawing as soon as a word is picked.
