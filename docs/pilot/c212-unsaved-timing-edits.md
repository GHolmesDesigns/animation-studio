# C212 timing edit reproduction

## Method

On a copy of the six-scene project, Chrome at 1440 × 900 was driven using the
C193 browser harness. The run selected opening words in scene order, clicked
Match to narration, then used Undo once. It played and paused from scene 4
before testing the drawing delay, Undo and end pause. The browser and server
were local and the project copy was isolated. Screen captures, field values,
project hashes and history snapshots are in the private run folder.

The opening-word selection produced five history entries across six choices.
Match reported that no frame fit in the zero-length gap at scene 4 and left
the saved project and history unchanged. Undo then removed the most recent
saved opening-word choice. Playback made no project change.

## Paths tested

| Path | Screen observation | Saved result |
| --- | --- | --- |
| Type without Enter or blur | The drawing start displayed 0:00.57 while the field retained focus. | The saved start remained 0:00.07 and both project and history hashes matched the preceding snapshot. |
| Ctrl+Z with the time field focused | The field returned to 0:00.07. | Project and history hashes stayed unchanged. The browser undid the text edit. |
| Enter on the drawing start | The saved-change receipt appeared beside the field. | The start moved from 0:00.07 to 0:00.57. Undo restored the original project bytes and removed the saved step from the Undo stack. |
| Enter a value that rounds to zero drawing time | The field showed “Enter a time such as 5.5 s or 0:05.50.” | Project and history hashes stayed unchanged. A separate 0.03 s drawing time was accepted and then undone. |
| Enter a start beyond the drawing limit | The field showed the latest permitted start and a suggestion. The layer name is omitted here. | The project hash stayed unchanged and no new Undo step appeared. |
| Submit during Undo | With the Undo response deliberately held in the browser, the field showed “History is changing. Try again when it finishes.” | Undo itself changed the project. The attempted edit added no further write, and releasing the response restored the field. |
| Type the end pause without leaving the field | The field displayed 1 s. | Project and history hashes matched the preceding snapshot. |
| Enter the end pause | The saved-change receipt said the scene now pauses for 1 s. | The last scene’s pause changed from 0 s to 1 s and one Undo step was added. |

## Result

OBS, typing without Enter or blur reproduces a value visible on screen with
no saved change for both a drawing start and an end pause. Enter saved each
value. The panel keeps a draft while typing and submits on Enter or blur.
INF, this is a possible explanation for the C206 reports. The page was
closed before a screenshot, so the owner’s actual path remains UNV. The
refusal and pending-Undo tests displayed errors. They do not establish that
the owner saw either error.

The private evidence includes `06-typed-without-commit.json`,
`07-control-z-in-field.json`, `08-drawing-saved.json`,
`09-drawing-undone.json`, `10-minimum-refused.json`,
`12-start-limit-refused.json`, `13-edit-during-undo.json`,
`14-undo-released.json`, `15-pause-typed.json`,
`16-pause-saved.json` and their matching screen captures.
`originals-comparison-private.json` records zero changed, missing or extra
files across all three originals after the run. The 81-file source used for
the test matched its recorded manifest before the run. The proposed follow-up
is to show the pending state beside a typed timing value. No product changes
were made in this reproduction.


