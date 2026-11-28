# Production plan and the produce command

Issues: [C065 - Produce an exported, scored cut from a production plan with one command](https://github.com/GHolmesDesigns/animation-studio/issues/138) · [C067 - Propose each scene's cue and object words from its opening phrase](https://github.com/GHolmesDesigns/animation-studio/issues/140) · [C071 - Start a closing scene that has no narration by rule](https://github.com/GHolmesDesigns/animation-studio/issues/150)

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
| `propose` | Proposes each scene's cue and each object's word by [decision 0047](../decisions/0047-propose-scene-cues-and-object-words-from-the-narration.md), as amended by [decision 0069](../decisions/0069-c097-start-rule-cue-before-word-wipe-layers-at-word.md), with the plan's own values kept as written, and starts a closing scene with no words by [decision 0048](../decisions/0048-start-a-closing-scene-with-no-words-by-rule.md). Writes `proposal.json` and prints it as a table. A phrase it cannot place, a cue that would not fall after the previous scene, or a closing scene with no time left, is refused here, before any cue is set | `proposeTimings` |
| `cues` | Sets each scene's cue from the proposal, in plan order | `setSceneCue` |
| `objects` | Sets each object's reveal from the plan and its word anchor from the proposal: the plan's objects in plan order, then the scene's other layers in draw order | `setObjectReveal`, `setObjectAnchor` |
| `fit` | Runs the paced fit for each scene into the window from its cue to the next cue (the last scene runs to the narration's end). A scene the new cue rule placed is fitted with its cue on the opening word and the cue is then moved back, so the pen's first stroke lands on the word. The finished picture holds with the pen off, and the change into the next scene is one 15-frame left-to-right wipe with the pen off ([decision 0064](../decisions/0064-wipe-between-scenes-and-hold.md)). A scene that would be refused as too dense finishes by tracing its longest contours, faster ([decision 0067](../decisions/0067-dense-scene-finish-trace-longest-faster.md)). A scene that still cannot finish its pen draws and leave that hold stops, by name. Produce does not add an in-scene wipe to buy the time | `fitSceneDrawWindow` |
| `freeze`, `export` | Freezes the project and exports the narrated 1080p MP4 | `freeze`, `exportSnapshot` |
| `scene-starts`, `report` | Writes `scenes.json` from the project's cues and the plan's character layers, then runs the motion report | `runMotionReport` |

It stops at the first refusal. A scene that cannot finish its pen draws and still leave a 15-frame hold before the next scene's wipe, even after the dense finish below, stops here, and the message names the scene (decisions 0064 and 0067). Produce does not insert an in-scene wipe to buy that time. The command names the step, the scene and the module's own error, and keeps everything written so far. The project is saved after the setup steps and after each accepted fit, so `project/project.json` is always the last valid state.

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
| `scenes[].phrase` | The scene's opening words, typed from the script (at least 3). The command finds them in the narration and places the cue by decisions 0047 and 0069 (see below). `null` on the last scene marks a closing scene with no words of its own, which starts where the narration's last spoken word ends (decision 0048, see below) |
| `scenes[].cueWord` | The scene starts at this narration word's start (an index into the project's words, `[MUSIC]` markers included; a marker is refused) |
| `scenes[].cueTicks` | The scene starts at this tick, **set by hand**. The command's output and `run-log.json` mark every such cue, so a reader can see which timings did not come from the narration |
| `scenes[].objects` | Per layer, by its name: `word` (the anchor word index, as `anchor-object.mjs` uses it, or `null` to keep the object untied to any word), `reveal` (`draw`, `wipe`, `fade` or `pop`, with a `direction` for a wipe) and `character` (true for the character's parts) |

Each scene takes exactly one of `cueWord`, `cueTicks` and `phrase` (`"phrase": null` counts as one). An object with no `word` in the plan, named in `objects` or not, takes the scene's opening word (decision 0047); one not named is drawn.

## Scene wipe and hold (decision 0064)

Inside a scene, a layer the plan left on the pen is drawn by the hand. Produce does not add an in-scene wipe, fade or pop to it. [Decision 0058](../decisions/0058-propose-fewest-density-wipes.md) remains the record of how few in-scene wipes would fit a too-dense scene; produce does not apply those wipes to keep the pen moving while art is already visible.

- **The cut.** At the next scene's cue the finished picture wipes left to right into the next scene for 15 frames (the default reveal duration). The pen is off for those frames. The frame before the wipe is the finished scene, pen off.
- **The hold.** After the pen's last stroke, the time left in the scene is the hold. Before a scene wipe that hold is at least 15 frames. The scene still lasts its narration window (decision 0047), and the video lasts the narration.
- **When the pen needs more time than the scene has (decision 0067).** The pen time a scene has is the lesser of 80% of its window and the window less the 21-frame pen lead after the incoming wipe (not in the first scene) and the 15-frame hold before the outgoing wipe (not in the last). A scene that needs more finishes this way, and a scene that fits is not touched:
  - contours leave the pen, shortest first, until the scene fits. Every pen layer keeps at least its longest contour;
  - contours longer than 150 px may draw at up to 11,400 px/s. Shorter contours and lifts stay at 5,700 px/s;
  - a contour that leaves the pen appears when its layer finishes, at one line weight (decision 0063). It takes no pen time;
  - the fit step's entry in `run-log.json` gives, for each scene so treated, the contours off the pen, the contours on it and the share of contour length still traced. The dense finish applies only to a scene with no plan reveal of its own and no anchored reveal. Other scenes are fitted as before.
- **When it still will not fit.** If even each layer's longest contour at 11,400 px/s does not fit, produce stops and names the scene. It does not wipe a layer inside the scene to buy the hold.
- **A layer the pen cannot draw.** If path proposal refuses it (`input.no-line-art`, `input.not-line-art` or `input.too-complex`) and the plan did not set a wipe, fade or pop, the layer is not given its own wipe, fade or pop, and no new reveal mode is added. The paths step lists it as `sceneWipeLayers`. In a scene after the first that the 21-frame rule cued, the layer stays off screen until the opening word and then appears at once (`visibleFromTicks` on its object cue; omitted when the layer shows from the first frame). The first scene, and a scene whose cue the plan set with `cueWord` or `cueTicks`, keeps the layer visible from the first frame, so the scene-change wipe carries it in. A plan wipe, fade or pop is unchanged (decision 0060).

## Proposed cues and object words (decision 0047)

A plan only has to give each scene's opening phrase. The `propose` step, after the words are imported and before anything is set:

1. **Finds each phrase** in the narration words, in plan order. Words and phrase are compared lower case with everything but letters, digits and apostrophes removed, and `[MUSIC]` markers are skipped. A phrase of *n* words matches where its first word is exact and at least ⌈2*n*/3⌉ of its words are in place, so a transcription error or two still lands on the real first word. Each scene searches after the previous scene's opening word, and the earliest match wins.
2. **Places the cue.** The first scene starts at 0. A later scene starts 21 frames before its opening word (the 15-frame wipe plus the 6-frame lift, decision 0069), rounded down to a whole frame. It is not pulled forward to the previous spoken word's end. If that cue would land at or before the previous scene's cue, the proposal stops and names the scene, and nothing is exported.
3. **Ties every object without a `word`** to the scene's opening word, wipes, fades and pops included. The single pen then draws them in draw order, so each one after the first is a pen wait (decision 0045).

The opening word is the phrase's first word, or the plan's `cueWord`, or for a `cueTicks` scene the first spoken word that starts at or after the cue. A `cueTicks` scene with no spoken word after its cue leaves its objects untied.

**The plan always wins.** A `cueWord`, `cueTicks` or `word` (including `null`) in the plan is used as written and marked `"set": "plan"`. Changing one changes only that item and what the rule takes from it: a scene's cue form changes its own cue, opening word and rule-set objects, and nothing in other scenes.

**Refusals.** A phrase is refused, before any cue is set, when:
- it has fewer than 3 words (the plan check refuses it before anything runs);
- it is not in the narration after the previous scene's opening word (`phrase.not-found`);
- it matches only at or before the previous scene's opening word (`phrase.out-of-order`).

The refusal names the scene and lists the three best-scoring positions by word index and text, with how many words were in place. Every refused phrase in the plan is reported in one run.

`proposal.json` is schema 2 (`cueRule` `0069`) and the same bytes for the same plan and words. Per scene it records the cue (`ticks`, `frame`, `set`, `step`: `first-scene`, `lead`, `after-narration`, `cueWord` or `cueTicks`, `setByHand`, and for a rule cue the opening word's start and the previous word's end; a closing scene has only the previous word's end), the matched phrase with its word indexes, the opening word, and each object in draw order with its word, text, start frame and `set`. A proposed cue no longer uses the step `previous-end`. The command prints it like this:

```
Proposed cues and object words (decision 0047; values in the plan win):
  scene  cue frame  cue set by                                              opening word            phrase        objects by the rule
  003    0          rule: first scene, at 0                                 1 "The" (frame 142.8)   5 of 5 words  8 on word 1
  004    396        rule: 21 frames before the opening word (decision 0069)  17 "So" (frame 417.6)   6 of 6 words  8 on word 17
  005    732        rule: 21 frames before the opening word (decision 0069)  41 "The" (frame 753.6)  5 of 5 words  10 on word 41
```

A line under the table lists, per scene, the objects whose word the plan set.

## A closing scene with no words (decision 0048)

A video can end on a scene that has no narration of its own, such as Week 1's scene 007, which plays over the music after the last sentence. The plan marks it with `"phrase": null`:

```json
{ "id": "007", "phrase": null }
```

- **Only last.** Only the plan's last scene can have `"phrase": null`, and never the first scene, which starts at 0. Anywhere else the plan is refused before anything runs (`plan.no-words-position`). A scene that gives no cue form at all is still refused (`plan.cue-form`), so a forgotten phrase never becomes a scene with no words.
- **Its start.** It starts where the narration's last spoken word ends, skipping `[MUSIC]` markers, rounded down to a whole frame. This is cue E's "never before the previous spoken word ends", with no opening word to lead. The proposal marks it `"set": "rule"`, `"step": "after-narration"`, `"setByHand": false`, with the word's end as `previousEndFrame`; the table prints it as "rule: after the last spoken word (no words)".
- **Its objects** are untied, since the scene has no opening word, and the proposal notes "untied: the scene has no words of its own". A `word` set in the plan is used as written.
- **Refusals**, at the `propose` step, before any cue is set: the start is at or before the previous scene's cue (`cue.no-words-order`); the last word ends at or after the narration's end, leaving no time (`cue.no-words-no-time`); or the narration has no spoken word (`cue.no-words-no-speech`).

The scene is then fitted like any last scene, into the window from its cue to the narration's end. The motion report grades it like any scene with no word anchors: the Wave 3 pacing rows gate, because decision 0045's report-only rows apply only to anchored scenes.

With the full Week 1 words (C063), phrases for 001–006 and `"phrase": null` for 007 give cues 0 / 396 / 732 / 1089 / 1409 / 1680 / 1899, none set by hand. Scenes 002–006 are 21 frames before the opening word. Cue E had placed those six frames later (0 / 402 / 738 / 1095 / 1415 / 1686), and 007 is unchanged because a closing scene still starts where the last spoken word ends.

## Output folder

The folder must be new or empty. It defaults to `<plan folder>/<id>`.

| Path | Contents |
| --- | --- |
| `run-log.json` | Every step with its scene, start and end wall-clock, ms and result. Also: every input with its SHA-256, the plan's hash, the repository commit, each cue's form with whether it was set by hand, and the overall result (`ok` or `stopped`) |
| `proposal.json` | The proposed cues and object words, with what set each one (above), plus any density wipes from decision 0058 |
| `handoffs/`, `proposals/`, `assembled/` | Each scene's intermediate folders |
| `project/` | The saved project, with its frozen snapshot under `renders/<id>/` |
| `words.json` | Only when the narration was transcribed |
| `<id>.mp4` | The narrated export |
| `scenes.json` | Scene starts and character layers for the report |
| `report/` | The motion report |

The fit step of `run-log.json` records, per scene, the cue, the rule step that set it, the window, and `heldUntilWord` (the scene-wipe layers held until the opening word; empty when none are held).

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
