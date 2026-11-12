# 0027. Write assembled handoffs as compact JSON

Status: accepted

Date: 2026-11-12

PRD sections affected: FR-AS-1; refines decision 0026

## Context

Assembling scene 005 with ink and fill-sweep paths (~880 paths) produced a pretty-printed `handoff.json` over the 1 MiB schema limit (`manifest.unreadable`). The same document compact is well under the limit. Card C032.

## Decision

1. **`assembleScene` writes compact JSON.** No pretty-indent. The importer already accepts either form; prepare-handoff and propose-paths may keep pretty output for small hand-edited fixtures.
2. **Limit unchanged.** The 1 MiB ceiling stays; the fix is encoding, not raising the cap.

## Consequences

- Real filled scenes assemble for C029 without a schema bump.
- Diffs of assembled handoffs are less readable; those folders stay outside the repository.
