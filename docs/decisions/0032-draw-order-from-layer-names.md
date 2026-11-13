# 0032. Draw order comes from layer names; split artwork must stack back to the still

Status: accepted

Date: 2026-11-12

PRD sections affected: AN-05, FR-AS-1; extends decision 0004 §2 and decision 0026 §4

## Context

In the C029 cut the character draws last in scenes 004 and 005, in the final 1.5–3 s, with fragments of the mug, arm and head arriving in the same frames. The approved cut draws him first. In scenes 003 and 005 the character shared layer A with the desk, laptop and chair, and in 005 with the cards, so he could not be ordered on his own. Decision 0026 §4 orders objects only by the order `--plan` options are typed, which is not a property of the artwork and is easy to get wrong.

The owner delivered the Week 1 PSD with the character on his own layers in scenes 003–005, named `NN-name` (`01-head`, `02-torso`, `10-desk`), with one PNG per layer in per-scene folders (`003/01-head.png`). The owner ran an ad hoc intake on it first (card #78 comment, 2026-11-12). This record makes that check part of the tool.

## Decision

1. **Draw number.** A layer name that starts with up to six digits followed by a space, `.`, `_`, `-` or the end of the name carries that number as its draw number: `01-head` is 1, `10-laptop` is 10. `3D-glasses`, `2nd` and `head` carry none. The number only sets when an object draws; it never changes stacking. Two layers in one scene with the same number (`1-x` and `01-y` are the same number) are refused, naming both layers, and nothing is written.
2. **Handoff.** `layers[].drawNumber` is an optional integer from 0 to 999999, distinct across a scene's layers. The schema version stays 1: a handoff without it opens as before. The `layers` array stays the stacking order, bottom first, exactly as in the PSD, so the final composited frame is unchanged by numbering.
3. **Unnumbered layers keep today's behaviour** and are listed by `prepare-handoff` so none is missed. A single-letter layer (`A`) is still matched to `<prefix>-003a.png` and still gets the id `lyr_003a`.
4. **Per-scene folders.** A layer is matched to `<components>/<scene>/<full layer name>.png`, compared without regard to case. `--components` names that folder (default: `--cells`, which still holds the approved still). In the scene folder a file called `Scene NNN.png` (the scene's own composite) and any subfolder (for example `_superseded`) are ignored; any other PNG without a layer, and any layer without a PNG, are refused by name. A named layer's id is `lyr_<scene>_<name with other characters as "-">` and its handoff file is `layers/<same>.png`; two names that map to one id are refused.
5. **Assembly default.** `assembleScene` orders objects by draw number: numbered planned layers ascending, then planned layers without a number in the order their plans were named. When no planned layer has a number the order is the order the plans were named, exactly decision 0026 §4. `--order <id>,<id>,...` (the `order` option) names the order explicitly, overrides both, and must name every planned layer exactly once. The command prints which rule applied and the resulting order, and lists planned layers that had no number. Stacking and within-object path order (C026) are unchanged. When plans disagree on a colour role, the first plan in the effective order keeps its hex (decision 0026 §2, now in draw order).
6. **Artwork intake check.** `checkArtworkIntake` / `scripts/check-artwork-intake.mjs --psd … --cells … [--components …] --scene 003 --scene 004` accepts split artwork only if, for each named scene, every layer is found and placed (decision 0004's position check is unchanged), every layer carries a draw number, and the layers composited over white in PSD stacking order match the approved still at a grayscale mean SSIM of at least 0.99. SSIM uses a 7×7 uniform window, sample covariance, K1 0.01 and K2 0.03 over integer luma, so a score is identical on every machine. The report also gives the share of pixels where any channel differs by more than 24. Every failure is collected, names the scene (and the layer where one applies), and nothing is written.

## Consequences

- Real Week 1 scenes 003–005 pass the intake check: SSIM 0.99990, 0.99999 and 0.99992, with 0.013%, 0.005% and 0.018% of pixels differing, against the owner's ad hoc 0.99994, 0.99999 and 0.99994 and the same pixel shares. The scores differ in the fifth decimal because the owner's SSIM variant is not recorded; the threshold leaves a margin of about 0.01.
- A mis-stacked or edited layer that changes a few hundred pixels fails the gate; a single stray pixel on a full-size still does not.
- An assembled scene carries `drawNumber` on its layers. A saved project keeps the draw order in its paths, so saving does not need the numbers.
- Out of scope, unchanged: character detection or segmentation, reordering paths inside an object, a studio page control for object order, any change to stacking, intake of line and fill on separate layers, and a "subject" field in the project schema.
- No new dependency; `docs/licenses.md` is unchanged. The fixture in `fixtures/numbered-layers/` is original synthetic art built by `scripts/build-numbered-layers-fixture.mjs`.
