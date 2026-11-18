# Production plan and the produce command

Issue: [C065 - Produce an exported, scored cut from a production plan with one command](https://github.com/GHolmesDesigns/animation-studio/issues/138)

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
| `cues` | Sets each scene's cue, in plan order | `setSceneCue` |
| `objects` | Sets each named object's reveal and word anchor | `setObjectReveal`, `setObjectAnchor` |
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
| `scenes[].cueWord` | The scene starts at this narration word's start (an index into the project's words, `[MUSIC]` markers included; a marker is refused) |
| `scenes[].cueTicks` | The scene starts at this tick, **set by hand**. The command's output and `run-log.json` mark every such cue, so a reader can see which timings did not come from the narration |
| `scenes[].phrase` | The scene's opening words. Finding the cue from them, by the rule in [decision 0047](../decisions/0047-propose-scene-cues-and-object-words-from-the-narration.md), is C067 ([#140](https://github.com/GHolmesDesigns/animation-studio/issues/140)); until then a plan with a phrase is refused |
| `scenes[].objects` | Per layer, by its name: `word` (the anchor word index, as `anchor-object.mjs` uses it), `reveal` (`draw`, `wipe`, `fade` or `pop`, with a `direction` for a wipe) and `character` (true for the character's parts) |

Each scene takes exactly one of `cueWord`, `cueTicks` and `phrase`. An object not named in `objects` keeps its defaults: drawn, with no anchor.

## Output folder

The folder must be new or empty. It defaults to `<plan folder>/<id>`.

| Path | Contents |
| --- | --- |
| `run-log.json` | Every step with its scene, start and end wall-clock, ms and result. Also: every input with its SHA-256, the plan's hash, the repository commit, each cue's form with whether it was set by hand, and the overall result (`ok` or `stopped`) |
| `handoffs/`, `proposals/`, `assembled/` | Each scene's intermediate folders |
| `project/` | The saved project, with its frozen snapshot under `renders/<id>/` |
| `words.json` | Only when the narration was transcribed |
| `<id>.mp4` | The narrated export |
| `scenes.json` | Scene starts and character layers for the report |
| `report/` | The motion report |

The same plan and inputs give byte-identical `project.json`, `scenes.json` and `motion-report.json`. The run log's wall-clock fields differ by run.
