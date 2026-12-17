# Editor timing walkthrough

Browser: Chrome/159.0.8154.59, headless, 1440 × 900. Synthetic eight-scene project, 48 s. Audio: local synthetic speech.

Source fixture hashes unchanged: 61 files. External requests blocked: 0.

Known visibility failures: none.

| Task | Result | Clicks | Keys (count) | Elapsed | Saved value |
| --- | --- | ---: | --- | ---: | --- |
| 1. Say how long the video is | Pass | 0 | None (0) | 2 ms | {"readout":"0:00.00 of 0:48","durationTicks":28800} |
| 2. Choose where each scene starts | Pass | 25 | None (0) | 3733 ms | {"phrases":["Amber marks the","Violet marks the","Silver marks the","Copper marks the","Green marks the","Golden marks the","Purple marks the","Scarlet marks the"],"wordListCapacity":{"height":296,"row":32,"gap":4,"padding":12,"fullRows":8}} |
| 3. Match to narration | Pass | 1 | None (0) | 511 ms | {"sceneTiming":[{"startTicks":0,"durationTicks":3180,"holdTicks":0},{"startTicks":3180,"durationTicks":3600,"holdTicks":0},{"startTicks":6780,"durationTicks":3600,"holdTicks":0},{"startTicks":10380,"durationTicks":3600,"holdTicks":0},{"startTicks":13980,"durationTicks":3600,"holdTicks":0},{"startTicks":17580,"durationTicks":3600,"holdTicks":0},{"startTicks":21180,"durationTicks":3600,"holdTicks":0},{"startTicks":24780,"durationTicks":4020,"holdTicks":0}],"narrationEndTicks":28800,"videoEndTicks":28800} |
| 4. Play from scene 4 | Pass | 3 | None (0) | 436 ms | {"startFrame":519,"pausedFrame":528} |
| 5. Make one drawing start 0.5 s later | Pass | 3 | Ctrl+a, 0, ., 5, 0, Enter (6) | 231 ms | {"beforeTicks":0,"savedTicks":300,"delayTicks":300} |
| 6. Undo the drawing change | Pass | 1 | None (0) | 186 ms | {"restoredTicks":0,"projectRestored":true} |
| 7. Make the end pause 1 s longer | Pass | 2 | Ctrl+a, 1, ., 0, 0, Enter (6) | 278 ms | {"beforeTicks":0,"savedTicks":600} |

## 1. Say how long the video is

Diagnostic clicks without scrolling: 0.
- read #frame-readout [0:00.00 of 0:48] — visible, window (983, 123)

## 2. Choose where each scene starts

Diagnostic clicks without scrolling: 0.
- click .opening-word-row[data-scene-id="scn_001"] [AmberChoose a wordNext] — visible, window (1103, 104)
- read [data-word-index="0"] [Amber, 0:00.00] — visible, window (302, 242)
- click [data-word-index="0"] [Amber, 0:00.00] — visible, window (302, 242)
- click .word-picker-action [Set opening word] — visible, window (300, 549)
- click .opening-word-row[data-scene-id="scn_002"] [VioletChoose a wordNext] — visible, window (1103, 133)
- read [data-word-index="4"] [Violet, 0:06.00] — visible, window (530, 242)
- click [data-word-index="4"] [Violet, 0:06.00] — visible, window (530, 242)
- click .word-picker-action [Set opening word] — visible, window (300, 549)
- click .opening-word-row[data-scene-id="scn_003"] [SilverChoose a wordNext] — visible, window (1103, 162)
- read [data-word-index="8"] [Silver, 0:12.00] — visible, window (750, 242)
- click [data-word-index="8"] [Silver, 0:12.00] — visible, window (750, 242)
- click .word-picker-action [Set opening word] — visible, window (300, 549)
- click .opening-word-row[data-scene-id="scn_004"] [CopperChoose a wordNext] — visible, window (1103, 191)
- read [data-word-index="12"] [Copper, 0:18.00] — visible, window (970, 242)
- click [data-word-index="12"] [Copper, 0:18.00] — visible, window (970, 242)
- click .word-picker-action [Set opening word] — visible, window (300, 549)
- click .word-picker summary [Choose a narration word] — visible, window (300, 194)
- click .opening-word-row[data-scene-id="scn_005"] [GreenChoose a wordNext] — visible, window (1103, 220)
- read [data-word-index="16"] [Green, 0:24.00] — visible, window (465, 278)
- click [data-word-index="16"] [Green, 0:24.00] — visible, window (465, 278)
- click .word-picker-action [Set opening word] — visible, window (300, 549)
- click .opening-word-row[data-scene-id="scn_006"] [GoldenChoose a wordNext] — visible, window (1103, 249)
- read [data-word-index="20"] [Golden, 0:30.00] — visible, window (690, 278)
- click [data-word-index="20"] [Golden, 0:30.00] — visible, window (690, 278)
- click .word-picker-action [Set opening word] — visible, window (300, 549)
- click .opening-word-row[data-scene-id="scn_007"] [PurpleChoose a wordNext] — visible, window (1103, 278)
- read [data-word-index="24"] [Purple, 0:36.00] — visible, window (922, 278)
- click [data-word-index="24"] [Purple, 0:36.00] — visible, window (922, 278)
- click .word-picker-action [Set opening word] — visible, window (300, 549)
- click .opening-word-row[data-scene-id="scn_008"] [ScarletChoose a wordNext] — visible, window (1103, 307)
- read [data-word-index="28"] [Scarlet, 0:42.00] — visible, window (403, 314)
- click [data-word-index="28"] [Scarlet, 0:42.00] — visible, window (403, 314)
- click .word-picker-action [Set opening word] — visible, window (300, 549)

## 3. Match to narration

Diagnostic clicks without scrolling: 0.
- click #animate-time-to-narration [Match to narration] — visible, window (1103, 374)

## 4. Play from scene 4

Diagnostic clicks without scrolling: 0.
- click #timeline-scene-scn_004 [Copper, starts 0:17.30, length 6 s] — visible, window (589, 758)
- click #btn-play [Play] — visible, window (400, 108)
- click #btn-play [Pause] — visible, window (400, 108)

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

Failed tasks: none. Unexpected failures: none. Stale known failures: none.
