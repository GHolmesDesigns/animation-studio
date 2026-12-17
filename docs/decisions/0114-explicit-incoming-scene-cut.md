# 0114. Allow an explicit cut when the scene lead cannot fit

Status: accepted

Date: 2026-12-17

PRD sections affected: AN-04, FR-AU-3

## Context

Decisions 0069 and 0112 retain a 15-frame scene wipe and six-frame pen lift.
Some narration gaps cannot accommodate that lead without delaying a drawing
beyond the existing word-start tolerance.

## Decision

Keep the wipe and its lead for existing projects and successful matches. When
the lead prevents a match, offer an explicit cut with its timing shown before
acceptance. Never select it automatically. A cut begins on the first frame at
or after the preceding speech ends, even when that falls just after an
off-grid opening word within the existing 100 ms tolerance. This amends the
opening-frame refusal in 0112 for an accepted cut only.

Store the incoming transition per scene and migrate older projects and frozen
snapshots with their wipe behavior intact. Preview and export use the same
transition compositor. Apply the transition and the matched timing together as
one edit. Refusals leave the project and history unchanged. Keep the drawing
speed, hold and other fitting limits. A hidden layer does not occupy the visible
opening drawing slot.

## Consequences

An animator can choose a hard cut for a short gap and review its effect first.
Projects open without a write. The match can still refuse when the frame or
remaining drawing window cannot meet the existing limits.
