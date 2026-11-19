# Production plan and the produce command

Issues: [C065 - Produce an exported, scored cut from a production plan with one command](https://github.com/GHolmesDesigns/animation-studio/issues/138) · [C067 - Propose each scene's cue and object words from its opening phrase](https://github.com/GHolmesDesigns/animation-studio/issues/140)

`node scripts/produce.mjs <plan.json> [--out <folder>]` turns a production plan into an exported, scored cut. It joins steps that each had their own script, so a multi-scene cut no longer needs a runner written for its card.

## What it runs

| Step | What it does | Reuses |
| --- | --- | --- |
| `intake` | Checks that every scene's numbered layers stack back to its still | `checkArtworkIntake` |
| `handoff` | Prepares each scene's handoff from the PSD and its exports | `prepareHandoff` |
| `paths` | For each layer: path proposals and fill sweeps, then every unresolved region resolved in one batch and the plan approved. The number resolved this way is logged per layer | `proposePaths`, `proposeFillSweeps`, `ProposalSession` |
| `assemble` | Assembles the scene in its numbered draw order | `assembleScene`, `remasterScene` |
| `project` | Creates the project and imports the narration WAV | `ProjectSession` |
| `words` | Imports the plan's word timings, or transcribes the narration on this machine when the plan names none (`WHISPER_MODEL`, decision 0039) | `importNarrationWords`, `transcribeToFile` |
| `propose` | Proposes each scene's cue and each object's word by [decision 0047](../decisions/0047-propose-scene-cues-and-object-words-from-the-narration.md), with the plan's own values kept as written. Writes `proposal.json` and prints it as a table. A phrase it cannot place is refused here, before any cue is set | `proposeTimings` |
| `cues` | Sets each scene's cue from the proposal, in plan order | `setSceneCue` |
| `objects` | Sets each object's reveal from the plan and its word anchor from the proposal: the plan's objects in plan order, then the scene's other layers in draw order | `setObjectReveal`, `setObjectAnchor` |
| `fit` | Runs the paced fit for each scene into the window before the next cue (the last scene runs to the narration's end) | `fitSceneDrawWindow` |
| `freeze`, `export` | Freezes the project and exports the narrated 1080p MP4 | `freeze`, `exportSnapshot` |
| `scene-starts`, `report` | Writes `scenes.json` from the project's cues and the plan's character layers, then runs the motion report | `runMotionReport` |

It stops at the first refusal. The command names the step, the scene and the module's own error, and keeps everything written so far. The project is saved after the setup steps and after each accepted fit, so `project/project.json` is always the last valid state.

## The plan file

The plan is JSON, checked in full before anything runs. A field the schema does not know is refused, with its path. Paths are relative to the plan file's folder unless absolute.

```json
{
  "schemaVersion": 1,
  "id": "week1_full",
  "name": "Week 1, full video",
  "psd": "art/1920x1080_The_Spine_Week_01-.psd",
  "cells": "art/cells",
  "components": "art/components",
  "narration": "audio/narration.wav",
  "words": "audio/words.json",
  "hand": "art/hand-right-marker-arm.png",
  "scenes": [
    {
      "id": "003",
      "cueWord": 1,
      "objects": {
        "02-head": { "word": 1, "character": true },
        "07-laptop": { "reveal": { "mode": "wipe", "direction": "left-to-right" } }
      }
    }
  ]
}
```

| Field | Meaning |
| --- | --- |
| `id`, `name` | The project's id (lower-case letters, digits, underscores) and name. The MP4 is `<id>.mp4` |
| `psd`, `cells`, `components` | The layered PSD, the folder of approved stills, and the per-scene export folders (`<components>/<scene>/NN-name.png`; defaults to `cells`) |
| `narration` | The narration WAV |
| `words` | Optional. A word-timings file whose `narrationSha256` matches the WAV. A re-run uses it instead of transcribing again |
| `hand` | Optional. The hand art the pen draws with |
| `scenes[].id` | The three-digit scene number, in the order the scenes play |
| `scenes[].phrase` | The scene's opening words, typed from the script (at least 3). The command finds them in the narration and places the cue by decision 0047 (see below) |
| `scenes[].cueWord` | The scene starts at this narration word's start (an index into the project's words, `[MUSIC]` markers included; a marker is refused) |
| `scenes[].cueTicks` | The scene starts at this tick, **set by hand**. The command's output and `run-log.json` mark every such cue, so a reader can see which timings did not come from the narration |
| `scenes[].objects` | Per layer, by its name: `word` (the anchor word index, as `anchor-object.mjs` uses it, or `null` to keep the object untied to any word), `reveal` (`draw`, `wipe`, `fade` or `pop`, with a `direction` for a wipe) and `character` (true for the character's parts) |

Each scene takes exactly one of `cueWord`, `cueTicks` and `phrase`. An object with no `word` in the plan, named in `objects` or not, takes the scene's opening word (decision 0047); one not named is drawn.

## Proposed cues and object words (decision 0047)

A plan only has to give each scene's opening phrase. The `propose` step, after the words are imported and before anything is set:

1. **Finds each phrase** in the narration words, in plan order. Words and phrase are compared lower case with everything but letters, digits and apostrophes removed, and `[MUSIC]` markers are skipped. A phrase of *n* words matches where its first word is exact and at least ⌈2*n*/3⌉ of its words are in place, so a transcription error or two still lands on the real first word. Each scene searches after the previous scene's opening word, and the earliest match wins.
2. **Places the cue.** The first scene starts at 0. A later scene starts 15 frames (0.5 s) before its opening word, but never before the previous spoken word ends, rounded down to a whole frame.
3. **Ties every object without a `word`** to the scene's opening word, wipes, fades and pops included. The single pen then draws them in draw order, so each one after the first is a pen wait (decision 0045).

The opening word is the phrase's first word, or the plan's `cueWord`, or for a `cueTicks` scene the first spoken word that starts at or after the cue. A `cueTicks` scene with no spoken word after its cue leaves its objects untied.

**The plan always wins.** A `cueWord`, `cueTicks` or `word` (including `null`) in the plan is used as written and marked `"set": "plan"`. Changing one changes only that item and what the rule takes from it: a scene's cue form changes its own cue, opening word and rule-set objects, and nothing in other scenes.

**Refusals.** A phrase is refused, before any cue is set, when:
- it has fewer than 3 words (the plan check refuses it before anything runs);
- it is not in the narration after the previous scene's opening word (`phrase.not-found`);
- it matches only at or before the previous scene's opening word (`phrase.out-of-order`).

The refusal names the scene and lists the three best-scoring positions by word index and text, with how many words were in place. Every refused phrase in the plan is reported in one run.

`proposal.json` is the same bytes for the same plan and words. Per scene it records the cue (`ticks`, `frame`, `set`, `step`: `first-scene`, `lead`, `previous-end`, `cueWord` or `cueTicks`, `setByHand`, and for a rule cue the opening word's start and the previous word's end), the matched phrase with its word indexes, the opening word, and each object in draw order with its word, text, start frame and `set`. The command prints it like this:

```
Proposed cues and object words (decision 0047; values in the plan win):
  scene  cue frame  cue set by                               opening word            phrase        objects by the rule
  003    0          rule: first scene, at 0                  1 "The" (frame 142.8)   5 of 5 words  8 on word 1
  004    402        rule: 15 frames before the opening word  17 "So" (frame 417.6)   6 of 6 words  8 on word 17
  005    738        rule: 15 frames before the opening word  41 "The" (frame 753.6)  5 of 5 words  10 on word 41
```

A line under the table lists, per scene, the objects whose word the plan set.

## Output folder

The folder must be new or empty. It defaults to `<plan folder>/<id>`.

| Path | Contents |
| --- | --- |
| `run-log.json` | Every step with its scene, start and end wall-clock, ms and result. Also: every input with its SHA-256, the plan's hash, the repository commit, each cue's form with whether it was set by hand, and the overall result (`ok` or `stopped`) |
| `proposal.json` | The proposed cues and object words, with what set each one (above) |
| `handoffs/`, `proposals/`, `assembled/` | Each scene's intermediate folders |
| `project/` | The saved project, with its frozen snapshot under `renders/<id>/` |
| `words.json` | Only when the narration was transcribed |
| `<id>.mp4` | The narrated export |
| `scenes.json` | Scene starts and character layers for the report |
| `report/` | The motion report |

The same plan and inputs give byte-identical `proposal.json`, `project.json`, `scenes.json` and `motion-report.json`. The run log's wall-clock fields differ by run.

## Time log (C068)

Decision 0002 deferred full-production timing to the next real project. That project's time log lives in its output folder, beside `run-log.json`, and keeps two kinds of time apart:
- **hands-on minutes**, which the owner enters;
- **render wait**, which the produce command measured.

```text
node scripts/log-time.mjs <output-folder> --category <name> --minutes <n> [--note <text>]
node scripts/log-time.mjs <output-folder> --summary
```

**Logging an entry.** Each call appends one hands-on entry to `time-log.json`, with the category, the minutes, the note and the time it was entered.
- **Categories.** The four from decision 0002 are `artwork-preparation`, `cue-timing`, `motion-cleanup` and `revision`. Render wait is not a category you enter.
- **Minutes.** A number above 0, such as `12` or `7.5`.
- **Never rewritten.** Entries are not edited after they are written. To correct one, add another entry with a note.
- **Refused.** An unknown category, `render-wait`, zero, negative or non-numeric minutes, and a folder with no `run-log.json` are refused with a message, and the file is left as it was. A `time-log.json` the command did not write is refused the same way.

**Render wait.** It comes from the run log only: the produce command's own wall-clock for transcription (the `words` step, when it transcribed the narration), each fit, freeze, export and the report. The command's other steps (intake, handoffs, paths, assembly, project, the proposal, cues, objects, save, scene starts, and a words file read from the plan) take seconds. They are listed apart as "other command steps" and are in neither total. Nothing the owner does by hand is timed by the command.

**`--summary`.** It prints `time-summary.md` and writes it to the folder:
- hands-on minutes by category and in total, with the number of entries;
- render wait in total and by step;
- the other command steps.

The numbers come from `time-log.json` and `run-log.json` only, so the same two files always give byte-identical text.
