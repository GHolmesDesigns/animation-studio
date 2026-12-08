# 0086. The studio draws with the owner's hand

Status: accepted

Date: 2026-12-08

PRD sections affected: 10.4, AN-01, AN-03; builds on decision 0034 and the Flagship Explainer result in decision 0085

## Context

In the C146 export every scene read 0% hand on screen. Decision 0034 made the owner's hand a validated asset and `produce` passes its plan's hand to the freeze. The studio did not. `src/studio/export.js` froze without a pen file and `src/studio/preview.js` opened previews without one, so both drew `placeholder-marker.png`.

## Decision

This record builds on decision 0034. It does not change the intake rules, the hand's scale, or its movement.

1. **One studio hand.** The studio reads one hand from a git-ignored `hand/` folder at the repository root. `STUDIO_HAND` can name a different file (a hand PSD, or any one file of a PNG trio), as `STUDIO_PROJECTS_DIR` does for projects. It is a studio setting. The project document and its schema do not change, and setting a hand never changes `project.json`.
2. **Same hand everywhere.** Every studio preview frame and every studio export use that hand. Preview passes the loaded hand to `openProjectPreview`. Export passes the hand's path to the freeze as `penManifest`, so the snapshot pins it as decision 0034 describes.
3. **Checked once.** The hand is loaded through `loadPenAsset`, which runs decision 0034's intake, then reused. The files are statted on each request and the hand is reloaded only when one of them changes.
4. **Visible.** Deliver lists a Hand line that names the hand in use, says that no hand is set and the placeholder marker will be used, or shows the refusal reason.
5. **A refused hand stops the export.** A hand that fails intake stops the export before the freeze, so no render folder is created and the project folder is unchanged. Deliver shows the intake reason. Previews fail with the same reason. The studio never falls back to the placeholder silently.
6. **More than one hand.** If the folder holds more than one hand (PSDs, or PNG trios with different ids), the studio refuses and lists the files found. Other files in the folder are ignored.
7. **No hand set.** With no hand file, the studio keeps the placeholder marker and its frames are unchanged.

## Consequences

- The production hand stays outside git. Copy its files into `hand/`, or point `STUDIO_HAND` at them.
- The freeze reads the hand files once more when it pins them; the preview path reads them once.
- Choosing a hand in the browser, a hand per project, scene or object, and left-handed or rotated hands are still out of scope.
