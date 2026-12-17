# 0111. Editor walkthrough result

Status: accepted

Date: 2026-12-17

PRD sections affected: AN-04, TL-01, TL-03, TL-04

## Context

C188 evaluates whether the owner can time a real video in Animate without help.
The automated pass first tried the C174 eight-scene 5:4 copy. Matching was
refused under the existing drawing rules, so the walkthrough used Flagship.
The run did not export or grade the video or its drawing.

## Decision

**Fail.** The rule requires all seven tasks to be done alone. The owner reported
one task done alone and six done with help. The automated pass completed all
seven tasks and checked saved values. That establishes the recorded behavior
on the evaluation copy, and the owner result remains the basis of the decision.

## Results

The owner reported a 57-second video. Times in the owner column are the
reported task times. Automated times are elapsed run times in seconds.

| Task | Owner result and time | Automated result and time |
| --- | --- | --- |
| 1. Say how long the video is | Done alone, under 1 minute | OBS, 0.458 s. Read 0:57, with 34,480 ticks stored. |
| 2. Choose each scene's start | Done with help, about 1 minute | OBS, 77.415 s. Selected and checked six scene starts. |
| 3. Match to narration | Done with help, under 1 minute | OBS, 44.917 s. Saved starts were 0, 3,340, 7,280, 11,980, 25,460 and 30,480 ticks. |
| 4. Play from scene 4 | Done with help, under 1 minute | OBS, 9.050 s. Playback advanced from scene 4, starting at frame 599. |
| 5. Start one drawing 0.5 s later | Done with help, under 1 minute. The first attempt was refused by the minimum stroke duration; another saved. | OBS, 1.274 s. The cue and first stroke moved from 42 to 340 ticks, the nearest frame to the requested delay. |
| 6. Undo the drawing change | Done with help, under 1 minute. The original start returned. | OBS, 22.819 s. The cue returned to 42 ticks and saved project contents were restored exactly, excluding history and render caches. |
| 7. Extend the final pause by 1 s | Done with help, under 1 minute. The pause saved 1 s longer. | OBS, 2.908 s. The saved pause increased by 600 ticks. |

The owner reported that the remaining directions were confusing, that the
preview appeared intermittently, and that a fragment of scene 3 audio was
audible at the start of scene 4. UNV, the cause and reproducibility of the
preview and audio observations remain unverified. No cause is assigned here.

## Original integrity

OBS, the Flagship original's before and after manifests matched for 81 of 81
files. The C174 manifests matched for 105 of 105 files since the owner handoff.
An earlier comparison had found 96 missing history blobs and an empty history
log for C174. Its project content had matched in the earlier check. The cause
of the history difference is UNV, and the owner directed that it be left
untouched. The later match does not establish that the earlier history was
unchanged.

The private evidence remains outside the repository. The owner account is in
`owner-report-from-chat.md` and the automated checks are in
`automated-results.json`. The before and after manifests are
`flagship-before-owner.sha256.json`, `flagship-after-owner.sha256.json`,
`c174-before-owner.sha256.json` and `c174-after-owner.sha256.json`.

## Draft follow-up cards

These are drafts for the six assisted tasks. They have not been filed.

| Draft | Outcome and scope |
| --- | --- |
| 1. Choose scene starts without help | Make the word selection and saved start clear for each scene. Verify that the chosen starts persist. |
| 2. Match scenes to narration without help | Clarify the matching action and its result, including a drawing-rule refusal. Verify the saved starts. |
| 3. Play from a selected scene without help | Make the playback starting point clear. Reproduce the reported picture and audio behavior before deciding on any fix. |
| 4. Delay a drawing without help | Explain the minimum drawing duration and how to choose an allowed delay. Verify the saved start. |
| 5. Undo a timing edit without help | Make Undo and its result clear. Verify that the original saved start returns. |
| 6. Extend the final pause without help | Make the final pause field and saved change clear. Verify a one-second increase. |

## Consequences

The walkthrough fails the stated independence rule. The draft follow-ups
describe the assisted tasks for later consideration. This record makes no
product fixes and does not change matching rules, export, grading, Compose,
Deliver or Home.
