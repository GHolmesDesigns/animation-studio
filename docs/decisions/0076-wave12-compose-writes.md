# 0076. Wave 12 adds first Compose writes and local new project

Status: proposed

Date: 2026-12-01

PRD sections affected: CE-02, CE-03 (select and translate only), CE-04 (reorder, hide, lock), PM-03 (local blank project only); cites [0075](0075-wave11-read-only-compose.md) and [0008](0008-pilot-project-document.md). It does not edit them or the PRD.

## Context

Wave 11 made Compose read the open project's scenes, layers, cue still, and selection facts. Decision 0075 left canvas editing, scene writes, and new project for a later wave, and kept Stage 1 accounts out. Timing edits and the 1080p export path stay as Waves 9 and 10 left them.

## Decision

1. **Wave 12 is the first Compose write surface on the local pilot studio.** The layer dock can reorder layers (`drawOrder` / stack), show or hide them, and lock them. The scene list can add a blank scene, duplicate, delete (refusing to delete the last scene), and reorder. Order remains the project `scenes` array (decision 0008). Writes use the same open → mutate → save path as timing (`applyStudioTiming` and its kin).
2. **Compose canvas select and translate only.** Clicking the still selects a layer and syncs with the dock. Dragging translates that layer (bounds and that layer's paths together). Preview and export use the same engine. Scale, rotate, snap, align, group, multi-select, and undo/redo stay out.
3. **Home New project creates a blank local project.** One empty 1920×1080 scene, saved under the studio projects directory, then opened in Compose. No templates, brand kits, or authentication.
4. **Schema.** New layer fields (`hidden`, `locked`, and a translation offset or equivalent) extend the scene handoff where possible; project.json keeps scene membership and order. Every schema change ships a forward migration and an archived-fixture test.
5. **Stage 1 and later editor work stay out.** No cloud workspaces, Assets, Text, AI, Uploads, produce or Brightwell changes, 4K, or multi-aspect.

## Consequences

- Cards C114–C121 record the scope, then implement layer API and dock UI, scene API and list UI, layer translate in the engine, canvas select and move, and New project, in that dependency order (C116 after C115; C118 after C117; C120 after C115, C116, and C119; C121 after C117 and C118).
- Closing the Wave 8 and Wave 9 milestones is part of C114's housekeeping; their cards are already done.

## Not verified

- Whether Bulb & Board would accept the C099 cut.
