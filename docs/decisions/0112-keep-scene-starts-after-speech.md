# 0112. Keep scene starts after previous speech

Status: accepted

Date: 2026-12-17

PRD sections affected: AN-04, FR-AU-3

## Context

Decision 0069 places a scene 21 frames before its opening word to allow the
wipe and pen lift. When the sentence gap is shorter than that lead, the
previous scene's final words can play over the next scene.

## Decision

Keep the existing lead when it falls after all earlier spoken words. Otherwise
start on the first frame at or after the previous speech ends. Refuse a match
when no frame fits before the opening word, naming the scene and the gap.
Continue to enforce the existing wipe, pen lift and drawing-window rules.
Refuse a shortened lead before any edits when a drawn object cannot start
within 100 ms of its word after the wipe and lift. Name the scene and gap.
A wordless closing scene starts on the first frame at or after narration ends.

Opening an existing project only marks scene starts inside spoken words on
the Voice row. It does not retime scenes or write history. Reading history
hides expired steps in memory. Edits and history actions still prune them
on disk.

## Consequences

A short gap may leave less time before the opening word. The pen remains off
during the incoming wipe and lift, and the existing fit can still refuse a
scene that cannot finish within its window. Saved word timings remain intact.
