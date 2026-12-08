# Internal production pilot

This folder contains the fixed inputs and review records for the first Animation Studio production pilot.

- [`baseline-manifest.md`](baseline-manifest.md) identifies the selected source segment, artwork, narration, cue points, revision brief, reviewer, reusable tools, and gates.
- [`comparison-scorecard.md`](comparison-scorecard.md) is the rubric, time log, linked outputs, and evaluation results for comparing the current workflow with the pilot workflow (C029 matched-revision **Pass**, decision 0029; Wave 3 motion **Pass** after C049, decision 0037, citing the C040 Fail in decision 0035; C010 / C018 / C021 Fail history retained).
- [`motion-targets.md`](motion-targets.md) is the Wave 3 automated motion gate table (C034 / decision 0030): baseline measurements, thresholds, and the `motion-report` command. "Whole-video runs" covers `--whole-video`, the read-only `--reference <approved.mp4>` and the 45-frame page-clear limit (C069).
- [`sync-targets.md`](sync-targets.md) is the Wave 4 object-start gate (C050, C057): the 0.5 s gate against each object's selected narration word (decision 0041), the approved start frames kept as a separate reference drift, edge band, and minimum measured pixels.
- [`production-plan.md`](production-plan.md) describes the production plan file and `node scripts/produce.mjs`, which turns a plan into an exported, scored cut in one command (C065). A scene can give only its opening phrase: the command proposes its cue and object words by decision 0047, with each scene after the first cued 21 frames before its opening word (decision 0069), and writes them to `proposal.json` (C067). A closing scene with no words of its own (`"phrase": null`) starts where the last spoken word ends (C071, decision 0048). `node scripts/log-time.mjs` keeps the production's time log beside it: hands-on minutes entered by category, render wait read from the run log (C068).
- [`brightwell-full-manifest.md`](brightwell-full-manifest.md) lists the Brightwell full-production inputs (C086): layered PSD, stills, per-scene exports, supplied voiceover and narration WAV, with hashes, cover/closing/reference answers, and intake results.
- [`0061-c087-brightwell-production-result.md`](../decisions/0061-c087-brightwell-production-result.md) records C087's Brightwell full production: Fail after export (hand height on 001/002/006; one late start on 005).
- [`0062-c088-brightwell-revision-not-run.md`](../decisions/0062-c088-brightwell-revision-not-run.md) records C088's Brightwell revision: the brief is kept word for word, and no revised cut was produced. Contour weight is C090; a between-scene wipe and a settle are C091.
- [`0001-internal-production-pilot.md`](../decisions/0001-internal-production-pilot.md) records the Wave 1 sequence and scope.
- [`0002-measure-revision-before-full-production.md`](../decisions/0002-measure-revision-before-full-production.md) records why the first pilot compares revision time and defers full-production timing to the next real project.
- [`0012-pilot-evaluation-recommendation.md`](../decisions/0012-pilot-evaluation-recommendation.md) records the C010 Fail on the production sample and the decision to run a narrower prepared-art pilot next.
- [`0013-local-studio-server.md`](../decisions/0013-local-studio-server.md) records the local studio page used to open, preview and export a saved pilot project.
- [`0014-prepared-art-pilot-result.md`](../decisions/0014-prepared-art-pilot-result.md) records the C018 prepared-art first/revised cuts and the still-Pending matched 20% timing gate.
- [`0015-layer-raster-reveal-finals.md`](../decisions/0015-layer-raster-reveal-finals.md) records when prepared layer rasters appear in `renderFrame`.
- [`0016-matched-revision-visual-pass-timing-pending.md`](../decisions/0016-matched-revision-visual-pass-timing-pending.md) records the C021 visual Pass before existing-workflow timing landed (superseded by 0018).
- [`0017-matched-revision-20-percent-pass.md`](../decisions/0017-matched-revision-20-percent-pass.md) records the matched 20% active-revision-time measurement (overall Pass superseded by 0018).
- [`0018-c021-visual-review-not-performed.md`](../decisions/0018-c021-visual-review-not-performed.md) corrects the record: the owner had not reviewed the C021 renders, so the Pass was withdrawn.
- [`0019-c021-owner-review-fail.md`](../decisions/0019-c021-owner-review-fail.md) records the owner review of the C021 renders: five visual rows and the overall pilot result are Fail.
- [`0021-drawing-pen-compositing.md`](../decisions/0021-drawing-pen-compositing.md) records the C024 pen in `renderFrame`.
- [`0022-c024-owner-pen-review-fail.md`](../decisions/0022-c024-owner-pen-review-fail.md) records the owner Fail of that pen on the prepared-art pilot cut (still fixture boxes, not real scene 005 contours).
- [`0023-c024-owner-pen-review-partial-pass.md`](../decisions/0023-c024-owner-pen-review-partial-pass.md) records a later owner Partial pass on a production-contour review cut; full export still required before Pass.
- [`0029-c029-wave2-matched-comparison-pass.md`](../decisions/0029-c029-wave2-matched-comparison-pass.md) records the C029 re-run: owner Pass on five visual rows and overall matched-revision **Pass**.
- [`0035-c040-wave3-automated-rescore.md`](../decisions/0035-c040-wave3-automated-rescore.md) records the C040 automated rescore: final-frame SSIM Pass, three motion gates Fail, thresholds unchanged. C046 and C047 cleared jumps and character-first. C048 left scene 003 hand height Fail at 41.3%.
- [`0037-wave3-motion-result-pass.md`](../decisions/0037-wave3-motion-result-pass.md) records the C049 re-score: the drawing window starts at 1% coverage, scene 003 hand height is 52.2%, and the Wave 3 motion result is Pass. Thresholds are unchanged.

`Pending` is a blocking state. A pending input, observation, or review cannot be scored as a pass and keeps the affected comparison incomplete. `Fail` is also blocking: a failed quality gate stays visible and cannot count as an overall pass.

## Local studio page

1. Save a pilot project folder (with `project.json`) into the projects directory. Default: `<repo>/projects/` (git-ignored). Override with `STUDIO_PROJECTS_DIR`.
   The studio draws with one hand: copy its files into `<repo>/hand/` (git-ignored) or set `STUDIO_HAND` to a hand PSD or one file of a PNG trio. With no hand it draws the placeholder marker (decision 0086).
2. Start the studio: `npm run serve`. It listens on `127.0.0.1` only. Default port `3847` (override with `PORT`).
3. Open `http://127.0.0.1:3847/` in a browser on this machine. Pick a project to preview at 30 fps and export a narrated MP4.
4. `GET /api/status` returns `{ app: "animation-studio", version, projectsDir }` so other local tools can recognize this server.

Projects are still created and revised with the existing scripts; the page does not import PSDs or edit strokes.

## Windows desktop icon

1. From the repo folder on Windows, run `npm run desktop:install`. This creates an **Animation Studio** shortcut on the Desktop and in the Start menu. Both run `node scripts/open.js` minimized, using the checked-in `studio/logo-icon.ico`.
2. Double-click either shortcut. If the studio is not already running, the launcher starts `scripts/serve.js` (no console window) and opens the page in the default browser within about 10 seconds. Repeated clicks reuse the same server.
3. `npm run desktop:remove` deletes only those two shortcuts.
4. `npm run open` is the same launcher from a terminal.

### Troubleshooting

| Symptom | What to do |
|---|---|
| Message box says the port is in use | Another program is answering on that port (default `3847`). Stop it, or set `PORT` to a free port and run `npm run desktop:install` again so the shortcut still targets this repo. |
| Message box says the server did not start | Run `npm run serve` in a terminal to see the error. Fix that, then try the icon again. |
| Console flashes or Node is missing | Install Node.js 22+, reopen a terminal in the repo, and run `npm run desktop:install` so the shortcut points at the current `node.exe`. |
| Wrong or missing icon art | Confirm `studio/logo-icon.ico` and `studio/logo-icon.svg` are present, then re-run `npm run desktop:install`. |
