# 0075. Wave 11 reads the open project in Compose

Status: proposed

Date: 2026-12-01

PRD sections affected: CE-01, CE-02, CE-04 (read-only lists and facts only); cites [0074](0074-wave10-pilot-studio-shell.md) and [docs/design/README.md](../design/README.md). It does not edit them.

## Context

Wave 10 put workspace home, mode chrome, Animate, and Deliver on the local studio. Compose stayed a placeholder: no canvas, dock, inspector, undo, or aspect switching. Decision 0074 left a later wave free to deepen Compose without rewriting the pilot timing or export paths, and without starting the Stage 1 product shell.

## Decision

1. **Wave 11 reads the open project in Compose.** Compose lists that project's scenes, lists the selected scene's layers, shows a still of the scene's cue through the existing preview, and shows read-only facts for the selection. The selected scene survives reload. Nothing in this wave writes the project.
2. **Compose is not the scene editor.** No move, scale, rotate, snap, undo, redo, add, delete, or reorder. Assets, Text, AI, and Uploads stay Later. New project stays disabled.
3. **Stage 1 stays out.** No authentication, cloud workspaces, templates, library, or brand kits. Timing edits and the 1080p export path stay as Waves 9 and 10 left them.

## Consequences

- Cards C110–C113 implement the scene list, the layer dock, the scene still, and the read-only facts, in that dependency order (C111 and C112 after C110; C113 after C111).
- Later waves can add canvas editing without replacing the scene and layer lists.

## Not verified

- Closing the Wave 8 and Wave 9 milestones.
