# 0105. Editor time, names and the Animate layout

Status: accepted

Date: 2026-12-15

PRD sections affected: 5.6 (TL-01, TL-02), 6.6 (FR-TL-2), 8.2, 12.1

Cites [0036](0036-design-system-baseline.md), [0073](0073-wave9-timing-controls-in-the-studio.md) and [0074](0074-wave10-pilot-studio-shell.md). Those records and the PRD remain unchanged.

## Context

Wave 21 makes time readable in minutes and seconds and gives Animate one layout. The existing pilot uses cue and hold terminology and a frame readout. The reference layout records the target for the following cards.

## Decision

1. **Show moments as minutes:seconds.hundredths**, such as `0:32.08`. Show lengths under a minute in seconds, such as `1.64 s`. Use minutes:seconds for ruler marks, project lengths and export progress, such as `0:57`.
2. **Accept typed seconds or minutes and seconds.** `32`, `32.08`, `0:32.08` and `1.64 s` are valid examples. On save, snap typed time to the nearest 1/30 second. Store integer ticks and keep edits on frames, as required by FR-TL-2.
3. **Use these names in the editor.** Cue becomes **Starts at**, Hold becomes **Pause at the end**, Draw duration becomes **Drawing time**, Word anchor becomes **Starts on word**, Object becomes **Layer**, and Time to narration becomes **Match to narration**.
4. **A scene stays on screen from its start until the next scene starts.** Moving the boundary between two scenes changes only those two scenes. Every other scene stays with its words.
5. **Animate has one top bar, layers for the selected scene on the left, and the picture and Play in the middle.** The timeline spans the full width below them, with a time ruler and Scenes, Layers, Voice and Music rows. The reference uses the existing design colors and type. Ink, Fill and Shading remain a later stage.

## Consequences

Later Wave 21 cards implement these rules in the studio. The static reference uses original geometric sample shapes and contains no owner artwork. The studio and project schema remain unchanged by this record.
