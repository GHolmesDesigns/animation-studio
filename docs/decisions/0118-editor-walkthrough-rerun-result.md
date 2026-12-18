# 0118. Editor walkthrough re-run result

Status: accepted

Date: 2026-12-18

PRD sections affected: AN-04, TL-01, TL-03, TL-04

## Context

C206 repeats the C188 walkthrough (decision 0111) after Wave 23 (C193 to C205,
with C207 to C209). The build was `main` at `9495250`. The C193 check of the
same seven tasks on that build passed with no known failures. Its report is
`c193-9495250.md`.

The card asked for the eight-scene 5:4 project first. OBS, Match to narration
still refused it, with `cue.drawing-no-gap` on scene 8. As the card allows, the
run used a copy of the six-scene Flagship project instead. The owner did these
tasks once before, with help, in C188, so a Pass would have shown less than a
first-time run. The run did not export or grade the video.

## Decision

**Fail.** The rule requires all seven tasks to be done alone. Task 2 needed
help, so the rule gives Fail whatever the other results are.

The owner reported the other six tasks as done alone. The saved project agrees
for none of the four tasks that save a change. Match to narration (task 3), the
drawing delay (task 5), its Undo (task 6) and the longer end pause (task 7) are
not in the saved project. Tasks 1 and 4 save nothing, so only the owner's
report covers them.

## Results

Owner times are as reported. The owner accepted recording the timing gaps for this run.
The saved-project column comes from the project
file and its history after the run.

| Task | Owner report and time | Saved project |
| --- | --- | --- |
| 1. Say how long the video is | Done alone, not timed. | Nothing to save. |
| 2. Choose each scene's start | Done with help. Not timed. The problem was reported about 5 minutes after the editor opened. | OBS, all six opening words were saved. |
| 3. Match to narration | Done alone, about 30 s. No message seen. | OBS, no match saved. History has no matching entry, and every scene start is unchanged. |
| 4. Play from scene 4 | Done alone. Tasks 4 to 7 took under 1 minute together. | UNV, playback saves nothing. |
| 5. Start one drawing 0.5 s later | Done alone. | OBS, no drawing start changed. |
| 6. Undo the drawing change | Done alone. | OBS, the run's only Undo happened during task 3. It took back the scene 6 opening-word choice. No drawing change existed to undo. |
| 7. Extend the end pause by 1 s | Done alone. | OBS, no pause changed. Every saved pause is 0 s. |

**Task 2.** The owner believed the scene 4 choice was not kept. The choice was
saved. INF, two things made it look lost. The word list outlines the first word
at or after the scene's current start, not the saved opening word
(`studio/word-picker.js`). Before matching, scene 4 starts inside the last words
of scene 3, so the outline sat on scene 3's last word. The list also clears the
selection after Set opening word, so only the opening-words panel showed the
saved choice. Claude explained this during the run, which is the help recorded.

**Tasks 3 and 5 to 7.** The editor writes each change when it is requested, with
no delayed save in the server or the page. What the owner saw on screen is UNV,
because the page was closed before a screenshot. OBS, on this build Match to
narration always writes a status beside its button unless the click is ignored.
A click is ignored with no message while an Undo or an earlier match is still
running. INF, the automated pre-run on the same copy took 31 s for Match,
which was refused until one explicit cut was accepted. The cause of the Undo
during task 3 is UNV.

## Original integrity

OBS, after the run the Flagship original's manifest matched for 81 of 81 files,
and the eight-scene 5:4 copy's matched for 201 of 201 files. The owner's working
copy changed only its project file and history.

The private evidence remains outside the repository: `owner-run-notes-private.md`,
`owner-results-draft-private.json`, `automated-results.json`,
`originals-before-private.json`, `originals-after-owner-run-private.json`,
`owner-copy-before-private.json` and `owner-copy-after-private.json`.

## Follow-up cards

These follow-up cards were filed as #440 through #445. The next walkthrough is tracked in #446.

| Card | Outcome and scope |
| --- | --- |
| 1. Mark the saved opening word in the word list | Outline the scene's saved opening word rather than its current start. Say that starts move when Match to narration runs. Covers task 2. |
| 2. Show every Match to narration result where the user is looking | Show success, refusal and cut offers beside the button at 1440 × 900 with no scrolling. Never ignore a click without saying why. Covers task 3. |
| 3. Find why timing edits were not saved | Reproduce tasks 5 and 7 on a copy before deciding on any fix. Covers tasks 5 and 7. |
| 4. Say which change an Undo takes back | Name the change before and after Undo, including Ctrl+Z. Covers task 6. |
| 5. Check what the user believes against what was saved | After each walkthrough task, compare the owner's account with the saved project. Applies to the next walkthrough. |
| 6. Match the eight-scene 5:4 project | Resolve the `cue.drawing-no-gap` refusal on scene 8 so the exit test can use the intended project. |

## Consequences

The Wave 23 exit test fails. The C193 check confirms that the controls can be
reached and that they work. It cannot show whether a person reads the result
correctly, and in this run the owner reports for tasks 3 and 5 to 7 differed from the
saved project. What appeared on screen is UNV.
The next walkthrough should compare the owner's account with the saved project
after each task. This record makes no product fixes and does not change the
rule, matching, export, grading, Compose, Deliver or Home.
