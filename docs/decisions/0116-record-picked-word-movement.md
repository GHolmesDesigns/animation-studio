# 0116. Record movement away from a picked word

Status: accepted

Date: 2026-12-17

PRD sections affected: TL-04, AN-04, CE-06

## Context

A new word pick leaves the drawing where it is until the next match. A drawing
that a person moved after matching can have the same saved cue and word as a
fresh pick. A paced match can also wait for the pen, so a start after the word
alone does not establish a user move.

## Decision

Record an optional `anchorMatchedTicks` on a picked word after a successful
match. It stores the fitted start relative to the scene, including a pen wait.
A manual start edit sets `anchorMoved` only when it leaves the word's frame or
the recorded matched frame. Returning to either clears the mark. A no-op or a
move between two pending, off-word starts does not establish a departure.

Picking, replacing or clearing a word clears both fields. Matching records its
new fitted start and clears movement. Rule-assigned words never carry either
field. Undo and Redo restore the saved timing and provenance together.

The project and frozen snapshot migrations leave historical picks and timing
intact and omit both fields. Their earlier movement is unknown. Opening a
project performs no write. The next explicit save writes the migrated state.

## Consequences

The editor can identify an explicit departure without guessing from a word
mismatch. Existing projects can establish a new matched start by timing again.
The warning presentation is a separate change.
