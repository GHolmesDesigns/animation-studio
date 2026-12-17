# 0117. Validate near-miss offers before saving

Status: accepted

Date: 2026-12-17

PRD sections affected: AN-04, TL-04, FR-AU-3

## Context

Decision 0115 permits an explicit one-frame exception after the normal match refuses. A proposed change can affect the next scene’s drawing and the remaining picture.

## Decision

Run the proposed start through the complete matcher on a separate session. Offer it only if every scene fits and the actual first stroke remains within the word and entrance limits. Compare all scene starts with the normal proposal to ensure only the offered start differs. Bind the offer to the current project, phrases and validated result. Recompute it on acceptance and save the complete match through the normal edit history.

Recognize a repeated match after reopening only when the saved next start equals the exception and the full validated trial reproduces every persisted scene timing field and the requested phrases. Return the existing project without writing or adding history. A saved cue alone cannot authorize further changes.

The current drawing budget ends at the next scene start. The saved end pause is appended outside that budget, so shortening it cannot satisfy the drawing refusal. Do not offer a pause change until the matcher actually budgets usable pause time.

## Consequences

A changed project or a failed trial leaves the saved project and Undo history unchanged. Successful normal matches retain their timing.
