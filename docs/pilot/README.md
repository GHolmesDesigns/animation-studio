# Internal production pilot

This folder contains the fixed inputs and review records for the first Animation Studio production pilot.

- [`baseline-manifest.md`](baseline-manifest.md) identifies the selected source segment, artwork, narration, cue points, revision brief, reviewer, reusable tools, and gates.
- [`comparison-scorecard.md`](comparison-scorecard.md) is the rubric, time log, linked outputs, and C010 evaluation result for comparing the current workflow with the pilot workflow.
- [`0001-internal-production-pilot.md`](../decisions/0001-internal-production-pilot.md) records the Wave 1 sequence and scope.
- [`0002-measure-revision-before-full-production.md`](../decisions/0002-measure-revision-before-full-production.md) records why the first pilot compares revision time and defers full-production timing to the next real project.
- [`0012-pilot-evaluation-recommendation.md`](../decisions/0012-pilot-evaluation-recommendation.md) records the C010 Fail on the production sample and the decision to run a narrower prepared-art pilot next.
- [`0013-local-studio-server.md`](../decisions/0013-local-studio-server.md) records the local studio page used to open, preview and export a saved pilot project.

`Pending` is a blocking state. A pending input, observation, or review cannot be scored as a pass and keeps the affected comparison incomplete. `Fail` is also blocking: a failed quality gate stays visible and cannot count as an overall pass.

## Local studio page

1. Save a pilot project folder (with `project.json`) into the projects directory. Default: `<repo>/projects/` (git-ignored). Override with `STUDIO_PROJECTS_DIR`.
2. Start the studio: `npm run serve`. It listens on `127.0.0.1` only. Default port `3847` (override with `PORT`).
3. Open `http://127.0.0.1:3847/` in a browser on this machine. Pick a project to preview at 30 fps and export a narrated MP4.
4. `GET /api/status` returns `{ app: "animation-studio", version, projectsDir }` so other local tools can recognize this server.

Projects are still created and revised with the existing scripts; the page does not import PSDs or edit strokes.
