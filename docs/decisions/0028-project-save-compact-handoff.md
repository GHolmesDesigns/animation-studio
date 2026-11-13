# 0028. Save and freeze scene handoffs as compact JSON

Status: accepted

Date: 2026-11-12

PRD sections affected: FR-AS-1; extends decision 0027

## Context

Decision 0027 made `assembleScene` write compact handoffs. Saving the C029 project (filled scenes 003–005) still failed: `saveProject` re-wrote each scene `handoff.json` with pretty-indent and hit the 1 MiB limit on scene 005.

## Decision

1. **`saveProject` and freeze snapshot scene copies write compact `handoff.json`.** Same encoding as assemble. `project.json` and `snapshot.json` were left pretty-printed; the C044 addendum below replaces that allowance.
2. **Limit unchanged.**

## Consequences

- Large filled scenes can live in an editable project and freeze for export.

## Addendum — Compact project.json and snapshot.json (C044)

Date: 2026-11-13

The allowance in §1 for pretty-printed `project.json` and `snapshot.json` no longer holds.

Saving the filled Week 1 project (scenes 003–005, measured 2026-11-13 outside this repository) still failed after compact handoffs. Pretty-printed `project.json` was 4,561,219 bytes. The same document as compact JSON is 1,312,092 bytes. The ceiling is 4,194,304 bytes. The bulk is the approved path copy.

1. **`saveProject` writes compact `project.json`.** `freezeRenderSnapshot` writes compact `snapshot.json`. Same encoding as assemble: no pretty-indent. Loaders accept either form. When the file on disk is over 4 MiB, the ceiling is measured on its compact JSON, so a previously saved pretty-printed project or snapshot still opens when that compact form fits. Schema versions stay 4 for projects and 3 for snapshots.
2. **Limit unchanged.** A document that is still over 4 MiB when compact is refused with `limit.exceeded`. The 4 MiB project and snapshot ceilings stay where they are.
