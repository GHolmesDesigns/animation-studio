# 0091. C157 Scene 005 hand-height correction

Status: recorded

Date: 2026-12-09

Card: [C157 - Bring Scene 005's hand height inside the approved band](https://github.com/GHolmesDesigns/animation-studio/issues/332).

This records the isolated Studio rerun for C157. It changes no product behavior, thresholds, or gates. The corrected editable project, export, and reports are outside the Git repository under `Documents/Animation Studio/pilot-eval-c157/`.

## Correction

The C155 baseline report measured Scene 005's median hand height at 41.1%, below the existing 43% lower bound. It attributed 34 low-height frames to `54-voice`, whose per-object median was 31.8%.

In a copy of the C155 Studio project, the existing `54-voice` art layer was moved up 120 px (bounds y=765 to y=645; offsetY=-120). Its owner-supplied artwork and hand asset were preserved. The approved 101-stroke schedule, object cues, draw durations, narration, and scene boundaries were retained. The C155 source project and evidence were not edited.

## Grade: Pass

The fresh 1,724-frame, 1920×1080, 30 fps export passes every scene gate and all whole-video checks. Scene 005's median hand height is 43.0556%, just above the unchanged 43% lower bound. The 34 `54-voice` hand frames measure 41.1%; the Scene 005 aggregate passes. The final frame matches the approved Scene 005 still at SSIM 0.965585. The fresh frame was visually inspected against the supplied still; the original drawing and owner hand remain in use.

The read-only approved-cut comparison matched six scene segments to six stills. The final nine-frame fade (reference frames 1765–1773) has no steady picture and is listed as unmatched; it does not change the motion grade. The source video and its reference role remain unchanged.

| Evidence | SHA-256 |
| --- | --- |
| Corrected editable `project.json` | `2C39705325DCC51059199D8A0F65B49DF31B2991AA2FF029BE605FB8F3FCC60F` |
| Fresh Studio export `renders/studio_mxgc7q86_1pzh/export.mp4` | `EE3222258A05BA7BAEED9E50D8E6AAE30B083E9E81F49D736F9D45B749CF06BD` |
| Final `reports/final-run2/motion-report.json` | `18F6CE17532900E622210B1FF3C12CEE22C27A21409D8552AEF1A91A89981614` |
| Final `reports/final-run2/motion-report.md` | `87EFFAA7C19A56149A94C1491EAC3143486D8E91F2208ACD71C95F3DE19048F8` |
| Final `reports/final-run2/contact-sheet.png` | `21A0D9AF7F01F37ECB31985DF70D4A1098896744A3B2F1657A0E19B8EA4EE0EC` |
| Final `reports/final-run2/flagged-frames.png` | `225D33CCB4FC43D8D2BD039EC0605B3A9DEBD4BD2E87FCBC178F4EEB7D9B1379` |
| Unchanged C155 source `project.json` | `05F34AA398E5BE5E6186F79B267B93B68F814AD205252CC88BE161B391A62F48` |
| Unchanged C155 source export | `C454F2D33E1CBE2705D03235ED1B056D7F34E6ECE6A5A1E234D47A5535C339A1` |
| Unchanged C155 final motion report | `0EFF1501DC587625E258E3F30680D071E64F2976638518D2EC0AB7976EA557BC` |

These corrected project and export hashes are the C158 handoff values.
