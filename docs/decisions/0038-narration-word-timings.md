# 0038. Store narration word timings on the project

Status: accepted

Date: 2026-11-14

PRD sections affected: TL-04, FR-AU-2, §11.1

Refines decision 0009, which stored one narration track and left word sync out of scope. This record covers storage only. It moves the project schema past the schema 4 pin in decision 0028.

## Context

Word-level sync needs each narration word on the project clock. Decision 0009 stores the WAV reference and its duration, and nothing about the words inside it. FR-AU-2 asks for word timings to be stored with the clip as neutral parameters, never a provider handle. Producing those timings from audio, and tying objects to words, are later cards.

## Decision

1. **Schema 5.** `narration.words` is `null`, or an ordered list of `{ text, startTicks, endTicks }`. Ticks are integers. Words do not overlap and stay inside the narration duration. `narration.wordsSource` is `null`, or `{ engine, model, narrationSha256 }`. The two fields are both null or both set. `narrationSha256` matches the clip digest.
2. **Timings file.** JSON `{ narrationSha256, engine, model, words: [{ text, startSeconds, endSeconds }] }`. Import converts seconds to ticks with round-to-nearest at 600 ticks per second. No floating-point time is stored.
3. **Refusals.** A hash mismatch, empty text, out-of-order words, overlapping words, a word outside the clip, or a project with no narration is refused. Word-level codes include the word index. The open project is not replaced.
4. **Replacing the narration** clears `words` and `wordsSource`, and the import result reports that it cleared them. The timings described the previous audio.
5. **No timing change.** Importing words does not change a cue, a stroke tick, a reveal, or a rendered frame. A freeze taken before and after differs only by the stored words.
6. **Migration.** Schema 4 and older documents open with `words: null` and `wordsSource: null`. The archived schema 4 fixture stays at schema 4 on disk.

## Consequences

- Project documents move to schemaVersion 5. Older folders still open.
- Aligning audio to words, binding objects to words, and editing a transcript stay out of scope.
- Snapshot schema stays 3. A new freeze copies the words onto the narration pin so the cut records them; older snapshots that omit the fields still open.
