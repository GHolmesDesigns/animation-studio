# 0028. Save and freeze scene handoffs as compact JSON

Status: accepted

Date: 2026-11-12

PRD sections affected: FR-AS-1; extends decision 0027

## Context

Decision 0027 made `assembleScene` write compact handoffs. Saving the C029 project (filled scenes 003–005) still failed: `saveProject` re-wrote each scene `handoff.json` with pretty-indent and hit the 1 MiB limit on scene 005.

## Decision

1. **`saveProject` and freeze snapshot scene copies write compact `handoff.json`.** Same encoding as assemble. `project.json` / `snapshot.json` may stay pretty-printed.
2. **Limit unchanged.**

## Consequences

- Large filled scenes can live in an editable project and freeze for export.
