# 0078. Wave 14 makes every studio write undoable

Status: proposed

Date: 2026-12-03

PRD sections affected: FR-CE-5, CE-06, 8.5; cites [0076](0076-wave12-compose-writes.md), [0077](0077-wave13-artwork-and-narration.md), [0010](0010-freeze-render-snapshot.md), and [0011](0011-narrated-mp4-export.md). It does not edit them or the PRD.

## Context

Waves 12 and 13 put studio writes on the local project: timing, layers, scenes, translate, PSD import, trace, narration, and time-to-narration (decisions 0076 and 0077). Those writes change the project and cannot be undone. Deleting a scene does not ask first (PRD 8.5). FR-CE-5 requires undo of every mutation, kept across reloads for 24 hours. CE-06 proposes a 200-step history for the product. This wave records the local cap.

The Wave 14 milestone already exists on GitHub as "Wave 14 - Undo every studio edit" (milestone 14). Its description names this decision. It holds C132–C135 (issues #269–#272). This record links that milestone; it does not create a second one.

## Decision

1. **History covers every studio write.** Undo and redo apply to every successful studio write: timing (`scene-cue`, `scene-hold`, `object-cue`, `object-duration`, `object-anchor`), layers (`stack-order`, `layer-hidden`, `layer-lock`), scenes (`scene-add`, `scene-duplicate`, `scene-delete`, `scene-reorder`), translate (`layer-translate`), PSD import (`scene-import-psd`), trace (`scene-trace`), narration, and time-to-narration. A refused write is not history.
2. **History lives in the project folder.** It stays with that project, so a reload or a studio restart still has it. It is not shared across projects.
3. **How long it is kept.** 24 hours across reloads (FR-CE-5), and at most 100 steps. CE-06's 200-step figure stays the product proposal; Wave 14 keeps 100.
4. **Exports and freeze snapshots are not undone.** They do not change the project (decisions 0010 and 0011), so they are neither recorded nor undone.
5. **Deleting a scene asks first.** The studio confirms before `scene-delete` (PRD 8.5). Cancel leaves the project as it is. The last-scene refusal stays as Wave 12 left it.
6. **These stay out of Wave 14.** Named versions, checkpoints, and restore (FR-PM-4). Autosave states (FR-PM-3). Collaboration or shared history.

## Consequences

- Milestone 14, "Wave 14 - Undo every studio edit", is the milestone for this decision. It already lists C132–C135.
- C132 records this scope. C133 asks before a scene delete and does not wait on history. C134 records each studio edit so it can be undone and redone, after this decision and Wave 13. C135 puts undo and redo on the project top bar and the keyboard, after C134.

## Not verified

- Whether Bulb & Board would accept the C099 cut.
