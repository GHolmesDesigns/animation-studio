# 0074. Wave 10 aligns the pilot studio to the design comps

Status: proposed

Date: 2026-11-30

PRD sections affected: PM-01, CE-01, RN-01–RN-04 (shell and layout only); cites [0073](0073-wave9-timing-controls-in-the-studio.md) and [docs/design/README.md](../design/README.md). It does not edit them.

## Context

Wave 9 put scene and object timing and a first timeline on the local studio project page. The four static comps in `docs/design/ui/` show the product Workspace home, Compose, Animate, and Deliver screens from PRD section 8.2. The design README states that the local studio is still the pilot operator surface, not the Stage 1 product shell, and that Compose as an editor, the AI dock, stroke editing, and the pro timeline stay later stages.

## Decision

1. **Wave 10 is the pilot studio shell from the design comps.** The local page gains workspace-home chrome, Compose / Animate / Deliver mode tabs on a project, an Animate layout that holds preview and the Wave 9 timing surface, and a Deliver layout for preflight, 1080p30 output, and the existing export queue.
2. **Compose stays a placeholder.** No canvas, dock, inspector, undo/redo, or aspect switching in this wave.
3. **PRD Stage 1 product shell is not this wave.** No authentication, cloud workspaces, Templates, Library, Brand kits destinations, 4K, multi-aspect, share links, or stroke/pro-timeline work.

## Consequences

- Cards C105–C109 implement shell chrome, home, Animate layout, Deliver layout, and path proposals in the shell, in that dependency order (C106–C108 after C105; C109 after C106).
- Later waves can deepen Compose and Stage 1 without rewriting the pilot timing or export paths.

## Not verified

- Closing the Wave 8 and Wave 9 milestones.
- Whether Bulb & Board would accept the C099 cut.
