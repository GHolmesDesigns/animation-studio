# 0004. Place trimmed layers with bounds and prepare handoffs from the layered PSD

Status: accepted

Date: 2026-11-10

PRD sections affected: 12.2 (Animation object transform), FR-AS-1

## Context

Decision 0003 defined the handoff with every layer image the size of the canvas. Running the Week 1 source through it showed that the prepared components are not canvas-sized: they are trimmed exports (for example `003a.png` is 1672×1080 and `005b.png` is 653×851 on a 1920×1080 canvas). The PSD layer records give each layer's rectangle, but for the top layer of most scenes the rectangle (`1921×1081` at `0,-1`) is the untrimmed layer and does not match the exported file, so the PSD alone does not say where the export sits.

Observed while checking the pilot manifest against the files: `005a.png` is 1913×969, not the 1920×1001 recorded in `docs/pilot/baseline-manifest.md`. The manifest is not edited here; it should be corrected by whoever owns the pilot record.

## Decision

1. **Layer bounds.** A handoff layer may carry optional `bounds` `{x, y, width, height}` (integers, inside the canvas). The layer image must match its bounds; without bounds a layer covers the whole canvas, so existing handoffs are unchanged and the schema version stays 1.
2. **Preparing a handoff from the Week 1 source.** `scripts/prepare-handoff.mjs` reads the PSD's layer tree (header and layer records only, read-only) and takes scene N as the Nth layer group from the top of the stack. Layer order, names, and stacking come from the PSD. Each PSD layer is matched to its export by letter (`A` to `<scene>a.png`).
3. **Placement.** When a layer's PSD rectangle matches its export in size and lies inside the canvas, that rectangle is its position. Otherwise the position is recovered by matching the export's opaque pixels against the approved still. The match must reproduce at least 97% of the pixels and be strictly better than every placement within three pixels, or the scene is refused. A position is never guessed.
4. **Refusal and output.** Any disagreement (a layer with no export, an export with no layer, an unplaceable layer, an unreadable PSD or still) is reported and nothing is written. The output folder must be new or empty and outside the source folder; the result is re-opened with the importer before it is kept.
5. **No invented paths.** The prepared handoff has `paths: []` and no color roles. Authored paths and draw order arrive with the stroke proposal (C004).
6. The prepared handoff copies the studio's approved artwork, so it is written outside the repository. Only the original synthetic fixture and synthetic test PSDs are committed.

## Consequences

- Scenes 003, 004, and 005 of the Week 1 source each produce a handoff that the studio opens, with positions verified against the approved stills (`003b` placed by pixel match agrees with its PSD rectangle).
- The pixel-match placement is evidence-based but still a heuristic: a layer that is mostly hidden under other layers in the still, or that has no opaque pixels, is refused until its position is supplied another way.
- The PSD reader supports standard PSD files only (not PSB), and the PNG decoder supports 8-bit RGB and RGBA without interlacing, which is what the preparation workflow exports. Anything else is rejected with an error.
- Still no new dependency; `docs/licenses.md` is unchanged.
