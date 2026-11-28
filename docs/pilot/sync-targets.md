# Sync targets (Wave 4)

Issues: [C050 - Score when each object starts against the approved cut](https://github.com/GHolmesDesigns/animation-studio/issues/106) · [C057 - Score actual starts against word anchors](https://github.com/GHolmesDesigns/animation-studio/issues/120)

Policy: [decision 0041](../decisions/0041-c056-wave4-sync-conflict-policy.md), option 1B (accepted 2026-11-15). The object-start gate compares an object's actual start with the start of its **selected narration word**. The approved starts in this file are **reference data**: the report shows each object's drift from them beside the gate and never scores against them.

Later cards (especially C055) treat a Fail on the word comparison as the acceptance evidence they must clear.

[Decision 0045](../decisions/0045-wave4-pen-waits-and-narration-pacing-reported.md) (C061, 2026-11-17) changes what the gate grades: a drawn object that **waited for the pen** is listed and is not graded. A late start with a free pen still fails. See "Pen waits" below. It reverses answer 1 of decision 0042 and nothing else.

Machine-readable copy: `src/motion-report/sync-targets.js` (approved starts and the `SYNC_POLICY` the report prints).

## Two comparisons

Every object row carries both, in separate fields and separate columns. They are never mixed, and a Pass on one says nothing about the other.

| | Word drift (gated) | Approved drift (reference only) |
| --- | --- | --- |
| Compares | video start − start of the object's selected word | video start − approved start (table below) |
| Decides Pass or Fail | **Yes**, within 15 frames, except for a pen wait (below) | **No** |
| JSON fields | `selectedWord`, `wordStartFrame` (the target frame), `wordDriftFrames` | `approvedStartFrame`, `approvedDriftFrames` |
| Markdown columns | Selected word, Target: word start, Word drift | Approved start (reference), Approved drift (reference) |

Drift is video minus target, so a positive number is a late start. An object can Pass the word gate while its approved drift is far outside 15 frames; the row still reads Pass and still shows the approved drift.

## Gate

| Setting | Value |
| --- | --- |
| Pass when \|video start − selected word start\| ≤ | **15 frames** (0.5 s at 30 fps), for an object the pen was free for at its word |
| Edge band around other layers | **4 px** at 480×270 analysis |
| Minimum measured pixels | **100** (below this: too small to measure, not gated) |
| Onset | 5% of peak reveal share, walking back from the 50% frame on a 5-frame sustained curve |

The tolerance is unchanged from C050. Decision 0041 changes only what it is measured against, and decision 0045 changes only which objects it is applied to.

## Selected word

The selected word is the narration word the object's cue is anchored to on the project (C053, `anchor { wordIndex }`). The report reads it from the project passed with `--project` and looks the index up in the project's `narration.words`. The target frame is that word's start on the narration clock, which is the cut's clock, and it is the frame `node scripts/anchor-object.mjs <project> --list-words` prints. Word anchors are not stored in `sync-targets.js` and the report never picks a word itself.

### Word-time check (C064)

The gate trusts the local transcriber's word start times (decision 0039, C052). C064 ([#137](https://github.com/GHolmesDesigns/animation-studio/issues/137)) checked them on 2026-11-18 against a measure that does not use the transcriber. It was prompted by the baseline manifest's cue notes, made by ear: frame 396 "lands within 'built'" and frame 690 "within 'them'". The transcriber puts "built" at 438–444 and "them" at 664–669, more than 15 frames from either note.

**Result: within the gate.** The transcriber's word times stand, and so do the Wave 4 sync results scored against them. The two manifest notes are what is off: both frames sit in the music bed, at the pause before "So" (418) and at the tail of "worked." (676–691). The manifest says its cue references give the audible phrase *around* each cue and do not put the first word on the cue frame.

**Method.** The probe script is `pilot-eval-c064/probe-word-times.mjs`, kept outside the repository; it is read-only and deterministic, and two runs gave byte-identical output.
- **Signal.** `Narration handoff - 003.wav` (SHA-256 `ad9c3fc9…`) is decoded by ffmpeg to mono 16 kHz and band-passed to the speech band, 300–3,400 Hz (two 2-pole high-pass and two 2-pole low-pass stages). The level is taken in 20 ms windows with a 10 ms hop.
- **Threshold.** The music bed plays throughout, so the median level of the non-silent windows sits on it: −27.67 dB. The speech threshold is that median plus *K* dB, set without the transcriber's labels. *K* = 8 is primary (−19.67 dB); 6 and 10 were run to show sensitivity.
- **Speech onset.** The first window at or above the threshold after at least 300 ms below it.
- **Compared with.** The transcriber's words in `pilot-eval-c055-rerun/words.json` (SHA-256 `670bd6eb…`): 57 words and 3 `[MUSIC]` markers.

| Check (*K* = 8) | Result |
| --- | --- |
| Phrase starts (a word after a `[MUSIC]` marker or a gap of 150 ms or more) against the nearest speech onset | 4 phrase starts: median 2.7, p90 6.0, max 6.0 frames. "The" 142.8 → 145.8, "So" 417.6 → 423.6, "The" 753.6 → 756.3 (the three C055 anchored to), "Nothing" 869.1 → 869.7 |
| Speech onsets after a pause with no transcribed word within 15 frames | 0 of 21 |
| Speech-level windows inside `[MUSIC]` markers (150 ms in from each edge) | 0 of 384, 0 of 223, 0 of 179: the transcriber's pauses hold no speech |
| Each word against the nearest syllable rise (weak: a word that starts on a soft consonant has no clean rise) | 57 words: median 2.7, p90 13.5, max 25.5 frames. The 13 words C055 anchored to are all within 10.5. Over 15: "briefs," "Two" "see" "the" "other," (all mid-phrase) |
| Frame 396 and frame 690 (the manifest notes) | −28.54 and −27.77 dB, at the bed level and below the threshold; the transcriber has `[MUSIC]` and the end of "worked." there |

**Sensitivity.**
- *K* = 10: the same phrase-start result (max 6.3 frames), no onset without a word, and a noisier weak check (p90 21.9).
- *K* = 6: the threshold is low enough that the 15-frame pause before "Nothing" no longer reads as a pause, so its nearest onset is "and" (21 frames earlier). It also finds one onset at the file's last second with no word, which is music.

Neither changes the result.

**What it does not show.** Word ends were not checked. The check covers the 32.87 s excerpt only; the full Week 1 narration (C063) is transcribed and read in C070. Nothing in `src/`, the model, `words.json` or decisions 0040–0046 changed.

### Proposed cues and words (C067)

In Wave 4 every anchor was chosen by hand from the approved cut. A new project has no approved cut, so the produce command now proposes the selected words itself, by [decision 0047](../decisions/0047-propose-scene-cues-and-object-words-from-the-narration.md) (accepted 2026-11-18). C067 ([#140](https://github.com/GHolmesDesigns/animation-studio/issues/140)) built it.
- **Scene cue.** The plan gives each scene's opening phrase, and the command finds it in the narration words. The first scene starts at 0. A later scene starts 21 frames before its opening word (decision 0069). A cue the plan sets is kept. The excerpt table below is the cue E run of 2026-11-19, whose later cues were 15 frames before the word.
- **Selected word.** Every object without a `word` in the plan is anchored to its scene's opening word. The single pen draws them in draw order, so only the first object in a scene is really timed to the word; each later drawn object is a pen wait (below) and is listed, not graded. A drawing that should land on a particular word needs its `word` in the plan.
- **Plan values win.** A `cueWord`, `cueTicks` or `word` in the plan is used as written, and `"word": null` keeps an object untied.
- **A closing scene with no words.** A last scene with `"phrase": null` starts where the narration's last spoken word ends, by [decision 0048](../decisions/0048-start-a-closing-scene-with-no-words-by-rule.md) (C071, [#150](https://github.com/GHolmesDesigns/animation-studio/issues/150)). Its objects are untied, so it has no anchors and is graded like any unanchored scene. A gated object in such a scene would fail as `word-anchor.missing`. Week 1's scene 007 has no sync targets, so without `--whole-video` none of its objects is gated. With `--whole-video` each of them reads "not tied to a word" and is still not graded ([decision 0052](../decisions/0052-whole-video-grades-every-word-anchored-start.md)).

The proposal is written to `proposal.json` in the produce output, with what set each cue and word. The report reads the anchors from the project as before: it grades a proposed word exactly as a hand-chosen one. The rule, the matching and the refusals are in [production-plan.md](production-plan.md).

**On the excerpt** (local run, 2026-11-19; the plan gave only the three opening phrases, with the reveals and character parts kept):

| | Result |
| --- | --- |
| Cues (frames) | 0 / 402 / 738, from the opening words 1 "The" (142.8), 17 "So" (417.6) and 41 "The" (753.6) |
| Objects | All 26 on their scene's opening word, set by the rule |
| Graded starts passing | 17 of 17: 4 of 4, 5 of 5 and 8 of 8 |
| Pen waits (longest) | 2 (2.40 s), 3 (3.57 s) and 2 (1.33 s) |
| Pacing rows that would fail, of 12 | 1: scene 003's hold, 0.53 s, report-only under decision 0045 |
| Median drift from approved starts (frames, reference only) | 53 / 77 / 35 |

This is the cut C066 measured for decision 0047 as "cue E with option 3", which set the same cues and words by hand: the MP4 is byte-identical (SHA-256 `2636aa09…`), and the project differs only in its id, name and approval hash. The C065 regression plan for C055's first cut, given `"word": null` on its two untied scene 003 objects (`30-whiteboard`, `06-screen-windows`), still reproduces that cut's MP4 (`fb68cd0e…`) and report. Left as it is, it would tie those two to word 1. Nobody has watched either cut; the results are the motion report's.

## Pen waits

There is one pen. A drawn object whose word arrives while the pen is drawing another object can only start when the pen is free. Under decision 0045 that is a **wait, not a miss**: the row reads `N/A` with reason `pen-wait`, however long the wait, and the wait is listed. Only a drawn object that starts late **while the pen was free** is graded and can Fail. Only the 15-frame comparison is waived: a missing or ambiguous word anchor and a missing video start still fail, whether or not the pen was busy. Wipes, fades and pops take no pen turn and are graded exactly as before.

### How the report decides the pen was busy

From the project's timeline alone, in integer project ticks, with no video:

1. Take the strokes the renderer puts the pen on (wiped, faded, popped and zero-time strokes are absent). Each stroke owns the time from the end of the stroke before it (the pen lifting toward it; for the first stroke, its own start) to its own end. An object's pen span is the time its strokes own, so the lift toward an object belongs to that object and a span ends at the object's last stroke.
2. The word's tick in the scene is its `startTicks` in the narration minus the scene's `cueTicks`.
3. The pen was **busy at the word** when another object's span contains that tick (start ≤ tick < end) and that span comes before this object's own. It was **free** otherwise: no object holds the tick (the word comes before the first stroke), the tick is inside this object's own span (the pen is drawing it, or already travelling to it), or the object was drawn before its word (that is not a wait). A word that lands the moment the previous object finishes is free.

Ticks are compared, not frames, so a word inside a frame cannot flip the answer. An object with no pen span (a wipe, fade or pop, or only zero-time strokes) is graded as before.

If the test cannot run for a scene (the project has no timeline for it, or the scene's start in the starts file and the project's `cueTicks` differ by a frame or more) no object in that scene is exempted, the scene grades as before, and the report says why.

### What the report lists

Each anchored scene carries a `penWaits` list in the JSON and a "Pen waits" table in the Markdown, one entry for every wait, in the order of the object-start table:

| JSON field | Meaning |
| --- | --- |
| `name`, `layerId` | The object that waited |
| `selectedWord` | The word's number and text |
| `wordStartFrame` | The word's start frame (the target) |
| `videoStartFrame` | The actual start, the video frame the row already shows |
| `waitFrames`, `waitSeconds` | Video start minus word start, in frames and in seconds. Nothing is rounded away, and a wait inside 15 frames is listed too |
| `heldBy` | The object the pen drew just before this one |
| `drawingAtWord` | The object the pen was on when the word was spoken |

`heldBy` and `drawingAtWord` are the same object when the pen was behind one drawing, and differ when it was behind a chain: scene 003's `05-arms-hands` on `work` was held by `04-torso` while `02-head` was drawing at the word.

An anchored scene also carries an `anchoredGrading` block (the decision, the four report-only rows, and whether the pen-busy test ran, with the reason when it did not). `objectStartPolicy` and `schemaVersion` are unchanged, and a scene with no anchors, or a report with no anchored scene, has none of these additions and is byte-identical to what it was before C061.

## Row results

Only gated objects are scored. A gated object with no usable selected word is a **Fail with a diagnostic**; the approved start is not used in its place.

| `reason` | Result | Meaning |
| --- | --- | --- |
| `within-gate` | Pass | Video start is within 15 frames of the word start. |
| `late` / `early` | Fail | Video start is more than 15 frames after / before the word start, for an object the pen was free for at its word. The note gives the frame count and the word. |
| `pen-wait` | N/A | A drawn object whose word arrived while the pen was drawing another object (decision 0045). Not graded, however long the wait; listed under "Pen waits". |
| `word-anchor.missing` | Fail | The object is gated and has no usable word: no narration words were supplied, or the anchor does not reach a word with a start frame. With `--whole-video`, an object that simply has no word is `not-tied` instead. |
| `word-anchor.ambiguous` | Fail | The object is tied to more than one different word. The note names them. |
| `video-start.missing` | Fail | The object has a word but no start could be measured in the video. |
| `not-gated` | N/A | Listed as not gated below. Approved drift is still shown. |
| `too-small` | N/A | Under the minimum measured pixels. |
| `no-sync-target` | N/A | The object is not in the table for its scene. |
| `not-tied` | N/A | `--whole-video` only. The object has no word anchor. The note reads "not tied to a word". |

The report JSON also carries an `objectStartPolicy` block (decision, gate frames, and which field is gated), so a saved report says which comparison it used.

## Whole video (`--whole-video`)

[Decision 0052](../decisions/0052-whole-video-grades-every-word-anchored-start.md) (C075, [#158](https://github.com/GHolmesDesigns/animation-studio/issues/158)). Only a run with `--whole-video` uses this rule. Without the flag the report is unchanged, byte for byte, and the sections above still describe it.

- Every object with a word anchor is gated. Its start is compared with its word's start at 15 frames (decision 0041). The excerpt table is not what decides that.
- A drawing that waited for the pen is listed and not graded (decision 0045).
- An object too small to measure stays N/A.
- An object with no word reads "not tied to a word" (`not-tied`) and is not graded. A missing video start, or a tie to more than one word, still fails.
- The excerpt table is not used. The approved-start columns are left out of the Markdown, and `approvedStartFrame` and `approvedDriftFrames` are null, because each scene's reference start comes from `--reference` (C069). `objectStartPolicy` keeps decision 0041's gate and sets `excerptTable` to `not used`; it has no `reference` comparison.

## Blank page clears (approved excerpt)

Measured by `scripts/motion-report.mjs` on the Week 1 baseline excerpt. Object starts use the page-clear window, not the narration cue alone.

| Blank run (inclusive) |
| ---: |
| 27–39 |
| 381–394 |
| 702–719 |
| 971–985 |

A scene's page clear is the blank run nearest its start, **when it starts within 45 frames (1.5 s) of it** (C069, [#142](https://github.com/GHolmesDesigns/animation-studio/issues/142)). On the excerpt, scenes 003, 004 and 005 pair with the runs at 27, 381 and 702: 27, 15 and 12 frames from their starts. A scene with no blank run that close has no page clear of its own, so its window starts at its own start, and the window before it ends there. Before C069 such a scene took the nearest run however far away, and in C066's cue D probe scenes 004 and 005 were measured from frame 0's blank page. The limit and how it was chosen are in [motion-targets.md](motion-targets.md), "Whole-video runs".

## Approved object starts (reference)

Absolute frames on the approved excerpt (narration time), measured by the same command on 2026-11-14. The 5% reveal frame is the start. These values are unchanged by decision 0041. The report shows drift from them as "Approved drift (reference)"; it does not score against them. `src/motion-report/word-anchor-starts.test.js` checks that `sync-targets.js` matches these tables.

### Scene 003

| Object | Approved start | Gated | Notes |
| --- | ---: | --- | --- |
| `06-screen-windows` | 42 | No | Approved cut draws this before the head; Wave 3 character-first keeps precedence (decision 0032). |
| `02-head` | 104 | Yes | |
| `04-torso` | 115 | Yes | |
| `10-chair-desk` | 117 | Yes | |
| `07-laptop` | 122 | Yes | |
| `05-arms-hands` | 160 | Yes | |
| `20-shelf-plant-mug` | 200 | Yes | |
| `30-whiteboard` | — | No | Too small to measure after the edge band. |

### Scene 004

| Object | Approved start | Gated |
| --- | ---: | --- |
| `01-head` | 395 | Yes |
| `02-arm-mug` | 408 | Yes |
| `03-torso` | 410 | Yes |
| `04-legs` | 432 | Yes |
| `10-chair-desk-laptop` | 457 | Yes |
| `31-window-plant-stack` | 524 | Yes |
| `30-calendar-plant-files` | 589 | Yes |
| `20-whiteboard` | 673 | Yes |

### Scene 005

| Object | Approved start | Gated |
| --- | ---: | --- |
| `01-head` | 720 | Yes |
| `02-arms-mug` | 720 | Yes |
| `10-chair` | 722 | Yes |
| `03-torso` | 723 | Yes |
| `11-laptop` | 726 | Yes |
| `12-desk` | 730 | Yes |
| `13-desk-cards` | 732 | Yes |
| `20-window-stacks` | 766 | Yes |
| `30-calendar-plant-files` | 808 | Yes |
| `40-whiteboard` | 854 | Yes |

## Command

```text
node scripts/motion-report.mjs <export.mp4> --scenes <starts.json> --out <folder> --project <project-folder>
```

`--project` is the project the cut was exported from. Object-start rows are produced only when it is given, because the selected words are read from its object anchors. The pen waits and the four report-only pacing rows (see [`motion-targets.md`](motion-targets.md)) are produced only for scenes that have a word-anchored object, which needs the project and its narration words.
