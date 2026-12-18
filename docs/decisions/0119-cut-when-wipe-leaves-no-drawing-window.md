# 0119. Offer cuts for a drawing window blocked by the incoming lead

Status: accepted

Date: 2026-12-18

PRD sections affected: AN-04, TL-04, FR-AU-3

## Context

A match can first refuse a short word gap and then, in the trial with that
scene cut, refuse an earlier scene whose incoming wipe and outgoing reserve
leave too little time for its drawing. The first cut alone cannot be offered
because the complete match still fails.

## Decision

After a failed match, also trial a cut for a noninitial scene whose drawing
fit reports `duration.too-dense` and whose incoming transition is a wipe.
Continue the existing complete-match trial with the proposed cuts. Offer the
cuts together only when the entire match passes, showing each scene's timing
and the removed wipe before explicit acceptance. Keep the proposal bound to the
current project and revalidate it on acceptance.

## Consequences

Successful normal matches retain their timing. Drawing limits and outgoing
reserves remain in force. A failed or stale trial leaves the project and
history unchanged. An accepted set of cuts and the match are one edit.
