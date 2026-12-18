# C193 editor timing check

Run locally with `node scripts/check-editor-tasks.mjs`. Set `CHROME_PATH` if Chrome is outside the standard Windows paths. The check exits with status 1 for any hidden control or incorrect saved result. Remove a task from the single known-failure set when its controls become visible. A stale entry also fails the check.

The run generates a disposable eight-scene project, original geometric strokes and timed narration. Windows desktop speech is used when available, with timed tones as a fallback. The original fixture is hashed before and after. Chrome uses a fresh profile and the server binds to a free loopback port. Hidden controls receive diagnostic DOM clicks so subsequent saved values can be checked without moving the panels. Those clicks still fail visibility.

The baseline below uses the editor from the indicated main commit. Only the check, tests and change fragment were added before the run. Playback position is transient and is reported as frames. The other results come from the displayed readout or the saved project.

Baseline commit b71a4aaa69e67ea1826e08ba572e5813eca1d18a.

## Saved-project check for each walkthrough task

After each task, record the owner's account and run
`npm run walkthrough:saved -- <project folder> --since <ISO timestamp>`.
Capture a whole-second timestamp with a time zone immediately before the task. In PowerShell, use
`(Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")`. History records
whole seconds, so consecutive tasks in the same second may repeat a saved
step. Save the
output privately and record the observed change in the final column. The
command reads the project and retained history without writing either. For
tasks 1 and 4, record the owner's account because they save nothing.

| Task | Owner result | Believed vs saved |
| --- | --- | --- |
| 1. Say how long the video is | | |
| 2. Choose each scene's start | | |
| 3. Match to narration | | |
| 4. Play from scene 4 | | |
| 5. Make one drawing start 0.5 s later | | |
| 6. Undo the drawing change | | |
| 7. Make the end pause 1 s longer | | |

The history stores each original save time. Undo time is unavailable, so
retained Undo entries show the original save time and the reversed values.
They can appear outside the requested period. Later edits can clear the
undone entries, and history is limited to the most recent 100 steps.

## Baseline report

Browser: Chrome/159.0.8154.59, headless, 1440 × 900. Synthetic eight-scene project, 48 s. Audio: local synthetic speech.

Source fixture hashes unchanged: 61 files. External requests blocked: 0.

Known visibility failures: 2, 3.

| Task | Result | Clicks | Keys (count) | Elapsed | Saved value |
| --- | --- | ---: | --- | ---: | --- |
| 1. Say how long the video is | Pass | 0 | None (0) | 2 ms | {"readout":"0:00.00 of 0:48","durationTicks":28800} |
| 2. Choose where each scene starts | Fail (known) | 24 | None (0) | 3162 ms | {"phrases":["Amber marks the","Violet marks the","Silver marks the","Copper marks the","Green marks the","Golden marks the","Purple marks the","Scarlet marks the"]} |
| 3. Match to narration | Fail (known) | 1 | None (0) | 503 ms | {"sceneTiming":[{"startTicks":0,"durationTicks":3180,"holdTicks":0},{"startTicks":3180,"durationTicks":3600,"holdTicks":0},{"startTicks":6780,"durationTicks":3600,"holdTicks":0},{"startTicks":10380,"durationTicks":3600,"holdTicks":0},{"startTicks":13980,"durationTicks":3600,"holdTicks":0},{"startTicks":17580,"durationTicks":3600,"holdTicks":0},{"startTicks":21180,"durationTicks":3600,"holdTicks":0},{"startTicks":24780,"durationTicks":4020,"holdTicks":0}],"narrationEndTicks":28800,"videoEndTicks":28800} |
| 4. Play from scene 4 | Pass | 3 | None (0) | 516 ms | {"startFrame":519,"pausedFrame":528} |
| 5. Make one drawing start 0.5 s later | Pass | 3 | Ctrl+a, 0, ., 5, 0, Enter (6) | 224 ms | {"beforeTicks":0,"savedTicks":300,"delayTicks":300} |
| 6. Undo the drawing change | Pass | 1 | None (0) | 183 ms | {"restoredTicks":0,"projectRestored":true} |
| 7. Make the end pause 1 s longer | Pass | 2 | Ctrl+a, 1, ., 0, 0, Enter (6) | 264 ms | {"beforeTicks":0,"savedTicks":600} |

## 1. Say how long the video is

Diagnostic clicks without scrolling: 0.
- read #frame-readout [0:00.00 of 0:48] — visible, window (1134, 553)

## 2. Choose where each scene starts

Diagnostic clicks without scrolling: 16.
- click #timeline-scene-scn_001 [Amber, starts 0:00.00, length 6 s] — visible, window (125, 758)
- click [data-word-index="0"] [Amber, 0:00.00] — NOT visible, window (14, 748), clipped by animate-controls content (14, 692), scroll (0, 0)
- click .word-picker-action [Start this scene here] — NOT visible, window (12, 976), clipped by animate-controls content (12, 920), scroll (0, 0); main content (12, 976), scroll (0, 0), outside window
- click #timeline-scene-scn_002 [Violet, starts 0:06.00, length 6 s] — visible, window (286, 758)
- click [data-word-index="4"] [Violet, 0:06.00] — NOT visible, window (14, 824), clipped by animate-controls content (14, 768), scroll (0, 0)
- click .word-picker-action [Start this scene here] — NOT visible, window (12, 1016), clipped by animate-controls content (12, 960), scroll (0, 0); main content (12, 1016), scroll (0, 0), outside window
- click #timeline-scene-scn_003 [Silver, starts 0:12.00, length 6 s] — visible, window (447, 758)
- click [data-word-index="8"] [Silver, 0:12.00] — NOT visible, window (14, 860), clipped by animate-controls content (14, 804), scroll (0, 0)
- click .word-picker-action [Start this scene here] — NOT visible, window (12, 1016), clipped by animate-controls content (12, 960), scroll (0, 0); main content (12, 1016), scroll (0, 0), outside window
- click #timeline-scene-scn_004 [Copper, starts 0:18.00, length 6 s] — visible, window (608, 758)
- click [data-word-index="12"] [Copper, 0:18.00] — NOT visible, window (14, 896), clipped by animate-controls content (14, 840), scroll (0, 0); main content (14, 896), scroll (0, 0), outside window
- click .word-picker-action [Start this scene here] — NOT visible, window (12, 1016), clipped by animate-controls content (12, 960), scroll (0, 0); main content (12, 1016), scroll (0, 0), outside window
- click #timeline-scene-scn_005 [Green, starts 0:24.00, length 6 s] — visible, window (769, 758)
- click [data-word-index="16"] [Green, 0:24.00] — NOT visible, window (14, 932), clipped by animate-controls content (14, 876), scroll (0, 0); main content (14, 932), scroll (0, 0), outside window
- click .word-picker-action [Start this scene here] — NOT visible, window (12, 1016), clipped by animate-controls content (12, 960), scroll (0, 0); main content (12, 1016), scroll (0, 0), outside window
- click #timeline-scene-scn_006 [Golden, starts 0:30.00, length 6 s] — visible, window (929, 758)
- click [data-word-index="20"] [Golden, 0:30.00] — NOT visible, window (14, 968), clipped by word-picker-words content (2, 186), scroll (0, 0); animate-controls content (14, 912), scroll (0, 0); main content (14, 968), scroll (0, 0), outside window
- click .word-picker-action [Start this scene here] — NOT visible, window (12, 1016), clipped by animate-controls content (12, 960), scroll (0, 0); main content (12, 1016), scroll (0, 0), outside window
- click #timeline-scene-scn_007 [Purple, starts 0:36.00, length 6 s] — visible, window (1090, 758)
- click [data-word-index="24"] [Purple, 0:36.00] — NOT visible, window (14, 1004), clipped by word-picker-words content (2, 222), scroll (0, 0); animate-controls content (14, 948), scroll (0, 0); main content (14, 1004), scroll (0, 0), outside window
- click .word-picker-action [Start this scene here] — NOT visible, window (12, 1016), clipped by animate-controls content (12, 960), scroll (0, 0); main content (12, 1016), scroll (0, 0), outside window
- click #timeline-scene-scn_008 [Scarlet, starts 0:42.00, length 6 s] — visible, window (1251, 758)
- click [data-word-index="28"] [Scarlet, 0:42.00] — NOT visible, window (14, 1056), clipped by word-picker-words content (2, 258), scroll (0, 0); animate-controls content (14, 1000), scroll (0, 0); main content (14, 1056), scroll (0, 0), outside window
- click .word-picker-action [Start this scene here] — NOT visible, window (12, 1032), clipped by animate-controls content (12, 976), scroll (0, 0); main content (12, 1032), scroll (0, 0), outside window

## 3. Match to narration

Diagnostic clicks without scrolling: 1.
- click #animate-time-to-narration [Match to narration] — NOT visible, window (12, 1174), clipped by animate-controls content (12, 1118), scroll (0, 0); main content (12, 1174), scroll (0, 0), outside window

## 4. Play from scene 4

Diagnostic clicks without scrolling: 0.
- click #timeline-scene-scn_004 [Copper, starts 0:17.30, length 6 s] — visible, window (589, 758)
- click #btn-play [Play] — visible, window (400, 538)
- click #btn-play [Pause] — visible, window (400, 538)

## 5. Make one drawing start 0.5 s later

Diagnostic clicks without scrolling: 0.
- click #timeline-scene-scn_001 [Amber, starts 0:00.00, length 5.3 s] — visible, window (125, 758)
- click #selected-layer-lyr_first [First drawing · 0:00.00] — visible, window (12, 286)
- focus #selected-layer-cue-scn_001-lyr_first [Starts at] — visible, window (12, 500)

## 6. Undo the drawing change

Diagnostic clicks without scrolling: 0.
- click #history-undo [Undo Time scenes to narration] — visible, window (1249, 9)

## 7. Make the end pause 1 s longer

Diagnostic clicks without scrolling: 0.
- click #timeline-scene-scn_008 [Scarlet, starts 0:41.30, length 6.7 s] — visible, window (1232, 758)
- focus #selected-scene-hold-scn_008- [Pause at the end] — visible, window (12, 542)

Failed tasks: 2, 3. Unexpected failures: none. Stale known failures: none.
