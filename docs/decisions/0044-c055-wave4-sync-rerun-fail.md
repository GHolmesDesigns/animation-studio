# 0044. C055 Wave 4 sync re-run result is Fail

Status: accepted (owner sign-off 2026-11-18)

Date: 2026-11-17

PRD sections affected: TL-04, AN-06

Note (2026-11-17): this record stays the as-run result. The same exports re-scored under decision 0045 read Pass; see [0046](0046-c055-wave4-sync-result-pass-under-0045.md).

Cites decisions [0029](0029-c029-wave2-matched-comparison-pass.md), [0037](0037-wave3-motion-result-pass.md), [0040](0040-c055-wave4-sync-result-fail.md), [0041](0041-c056-wave4-sync-conflict-policy.md), [0042](0042-wave4-pen-busy-wait-rule.md) and [0043](0043-anchored-fit-spare-time-between-runs.md). This result is separate from the C029 matched-revision Pass (0029) and the Wave 3 motion Pass (0037); neither is changed.

Decision 0040 is the stop record of the first C055 run (2026-11-15, stopped before export) and stays as history. This record is the result of the re-run that decision 0041 and 0042 called for, after C057, C058, C059 and C060 landed. The numbers and hashes are in the "Re-score after Wave 4 (C055)" section of `docs/pilot/comparison-scorecard.md`.

## Context

The re-run used the first run's inputs without change: the C048 first and revised projects with the C052 word timings imported and no anchors set, the same `words.json`, the same model, and the same nearest-word anchor table (the owner accepted every word pick in chat). It ran on `main` at `3a048a0` (with C057 word-anchor scoring, C058 same-word co-starts and window fit, C059 wait-for-the-pen, C060 no spare-time fills) plus this docs-only branch.

Every scene fit was accepted on both cuts, with no anchor refused and no export failure. Both cuts were exported (986 frames each) and scored by `scripts/motion-report.mjs` with unchanged thresholds: the 15-frame word gate (0041), the Wave 3 gates in `docs/pilot/motion-targets.md`, and final-frame SSIM of at least 0.95.

## Decision

1. **The Wave 4 sync result for C055 is Fail.** The card's stop rule applies on both of its counts:
   - **A gated start row fails.** First cut: 7 of 24 gated rows fail, all `late`. Revised cut, scenes 003 and 004 (14 gated rows): 5 fail, the same five as the first cut. The revised cut's scene 005 rows are reported and not scored; 2 of its 10 rows are late. The Pass condition (every gated first-cut row and every non-005 revised-cut row passes) is not met.
   - **Wave 3 rows that passed in the C049 re-score (0037) now fail.** On both cuts: scene 003 hold on the finished picture (0.33 s, gate at least 2.0 s) and scene 004 drawing share, hold, longest stall and hand on screen. First cut scene 004: 92.5%, 0.13 s, 3.00 s and 49.8%. Revised cut scene 004: 80.8%, 1.57 s, 3.00 s and 49.5%. Ten rows in all.
2. **What still passes.** Final-frame SSIM is at least 0.95 in every scene on both cuts (0.9975 to 0.9983). Jumps over 150 px with a lift under 2 frames are 0 in every scene, as C060's fit-only result predicted. Speed, median hand height and character-first pass in every scene. Every Wave 3 row passes in scene 005 on both cuts. 17 of 24 first-cut start rows pass.
3. **Every miss is a wait for the pen.** All 7 late rows are objects that the fit started after their word because the single pen was still drawing earlier objects (decision 0042), by 8.35 to 84.7 frames. No object that started on its word failed. The wait is reported per object; nothing was rounded away. The report measures the start as the frame the object reaches 5% of its reveal, a few frames after its cue (for example scene 005 `02-arms-mug` starts its cue 8.35 frames after its word and shows 20 frames late).
4. **What the fitted cuts show behind the Wave 3 failures.** These are measurements, not a root-cause analysis of the fit, and no fit rule was changed to rescue any row. A read-only probe of the 2 s hold followed (section "Probe of the 2 s hold" below).
   - Scene 003: `05-arms-hands` starts 47.3 frames after its word and ends near scene frame 291. The two unanchored drawn objects (`06-screen-windows`, `30-whiteboard`) follow it, and the last stroke ends at scene frame 384.8 of 396. The hold on the finished picture is 0.33 s.
   - Scene 004: the pen's last drawn object (`04-legs`) ends at scene frame 153 (of 294 in the first cut, 339 in the revised cut), and every later object is a wipe at its word. On both cuts the report's stall event runs from frame 592 to 682 (90 frames, the gate is 45), between the wipe at `an` (frame 588) and the wipe at `worked.` (frame 676). The pen draws nothing after scene frame 153, and hand on screen is 49.8% of the drawing window.
5. **Nothing was tuned.** No threshold, word pick, reveal mode, sync-target value, fit rule or code changed. The anchor table is the first run's table (`anchor-table.json` hash identical).
6. **Report repeatability.** The motion report was run twice on each re-exported cut and every report file (`motion-report.json`, `motion-report.md`, `contact-sheet.png`, `flagged-frames.png`, `flagged-frames.json`) is byte-identical across the two runs. The hashes are on the scorecard.

## Probe of the 2 s hold (2026-11-17)

After the re-run, a read-only probe checked why scene 003 was accepted with a 0.33 s hold, since decision 0042 (item 5) says the fit refuses a scene that breaks the 2 s hold. It used scratch copies of the unfitted C055 projects and of this branch's source, set the same anchors, ran the paced fits, and saved, froze and exported nothing. No repository file, no file in this pull request and no `pilot-eval-*` folder was written. The probe script is in a session scratchpad and is not committed.

- **Why scene 003 was accepted.** `fitAnchoredPaced` in `src/project/cues.js` reserves the 2 s hold only while the scene still has an unanchored wipe (`wipeInterval > 0`; the comment above `placeRunStarts` says the same). All three wipes in scene 003 (`20-shelf-plant-mug`, `10-chair-desk`, `07-laptop`) are anchored, so no hold was reserved and the deadline was the end of the scene window. This is the existing paced-fit rule applied to an anchored scene. Decision 0042 item 5 words it more broadly than the code does.
- **What reserving it does.** In a scratch copy with the reserve always on (one line changed), scene 003 is refused on both cuts with `anchor.wait-too-late`. `05-arms-hands` would start 1.58 s late (pen held by `04-torso` until 6.96 s), then `06-screen-windows` would start at 9.70 s and need 2.25 s, ending at 11.94 s, past 11.20 s, where the 2 s hold has to begin. So with these anchors and the pen waits, scene 003 cannot have a 2 s hold at the pace ceiling, and enforcing the rule would turn the hold Fail into a refused fit.
- **Scene 004 is different.** The same scratch copy accepts scene 004 on both cuts with the same waits (`02-arm-mug` +15.2, `03-torso` +49.5, `04-legs` +84.7 frames), so the pen deadline does not limit it. Its last object, `20-whiteboard`, is tied to `worked.` at frame 676, 14 frames before the first cut's scene ends at 690, so no pen timing can leave a 2 s hold there. The 3 s stall is the narration's pause between two wipes (item 4), which the pen cannot fill because every later object is a wipe at its word.
- **What this shows and does not show.** With the anchors and reveal modes as chosen, no fit change alone clears the hold and stall rows in scenes 003 and 004. It does not test the drawing-share and hand-on-screen rows, and nothing was rendered.

## Consequences

- C055 stays Fail, and the Wave 4 sync result is Fail. This record does not close Wave 4.
- Decision 0040 is superseded as the current C055 result by this record. It stays as the history of the first run.
- The owner chooses the next step. A change to a rule, a threshold or the fit needs the owner's explicit words and its own card or decision. None is started here.
  - The 7 late rows stay late unless a rule or the fit changes. Drawing the earlier object faster, a second pen and moving an anchor to another word were ruled out (0042, 0031); a separate tolerance for waited objects was not chosen (0042, answer 1).
  - The Wave 3 failures in scenes 003 and 004 follow from when the whole scene's objects are timed, not from one object. The probe above shows a fit change alone cannot clear the hold and stall rows with the anchors and reveal modes as chosen. The choice is between a change that needs the owner's explicit words (an anchor, a reveal mode or a threshold) and deciding which Wave 3 gates apply to narration-timed scenes. Neither is part of this card.
- The C029 Pass (0029) and the Wave 3 Pass (0037) remain valid for the runs they scored. They are not evidence that C055 passed, and this Fail is not evidence against them.

## Not verified

- Nothing was watched. The owner has not seen either cut, so this record makes no visual claim. The one-page reports are the record the owner signs.
- Local results only (the runner, the motion report, `npm run qa`). Remote CI on the pull request is separate. Nothing here is owner-run evidence yet.
- Report determinism was checked by running the report twice on one export of each cut, as the card asks. The exports were not repeated, so export repeatability is not tested.
- The cause statements in decision 1 and 4 come from the fit log and the report. Only the 2 s hold was probed (section above), in scratch copies with one line changed; the rest of the fit was not changed or probed, and the probe rendered nothing.
