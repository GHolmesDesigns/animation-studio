# 0019. Owner review fails the C021 prepared-art cuts on all five visual rows

Status: accepted

Date: 2026-11-11

PRD sections affected: 15, 16, AS-05, AS-11, AN-01, AN-02

Resolves the Pending rows left by decision 0018.

## Context

Decision 0018 withdrew the C021 visual Pass because the production reviewer (Garnie Holmes) had not watched the renders. On 2026-11-11 the reviewer watched the C021 pilot cuts (`pilot-eval-c021/out/first-cut.mp4` and `revised-cut.mp4`) and scored the five reviewer-judged rows:

| Row | Result | Reviewer's reason |
| --- | --- | --- |
| Source fidelity | Fail | Only a few squares are rendered, then the full PNG is displayed again. |
| Path direction | Fail | Same reason: there are no real contours to judge. |
| Path and pass order | Fail | Same reason. |
| Pen lifts | Fail | There is no pen. |
| Overlapping artwork | Fail | Same reason as source fidelity. |

The automated evidence cited in 0016 and 0017 was accurate for what it measured: final frames equal the approved stills because the layer PNGs are shown at the end of each object's strokes (decision 0015). What the reviewer saw is what that implies. The motion between the start and the final frame is a few fixture-scale rectangles, and then the finished artwork appears. Matching the last frame does not show that the artwork was drawn.

## Decision

1. **The five pilot rows are `Fail`**, with the reviewer's reasons above recorded on the scorecard.
2. **The overall pilot result is `Fail`.** The scorecard rule is that a pilot passes only if every required quality row passes and the time target is met. The timing target is met on the measurements. The quality rows are not.
3. **The 99.98% revision-time figure does not count as a pass.** It compares a scripted revision of a cut that does not draw the artwork with a hands-on revision of a cut that does. It stays on the record as a measurement and is not evidence of improvement.
4. **The C018 and C021 failures share one cause.** Layer-raster reveal (decision 0015) made the final frame match the still, but it did not make the artwork draw on, and the pilot has no hand or pen. Stroke plans in the C018/C021 cuts are fixture-scale rectangles authored from the stills' layout, not extracted from the real artwork.
5. **Do not re-run the matched comparison until the cuts draw the artwork.** A pass needs the real contours of the production art drawn in sequence, a visible pen or hand, and occlusion that holds while drawing.
6. **Do not start a second full production project** on this evidence. Prospective full-production timing stays deferred per decision 0002.

## Consequences

- Wave 1's quality gate is failed, not pending. The pilot has established working mechanics (preview, save and reopen, cues, freeze, narrated export) but not an acceptable result on real artwork.
- The path to a pass runs through the real-art stroke pipeline: approved path proposals for the production art (C019 brought 005a down to 38 review regions) and a pen or hand in `renderFrame`. These are separate cards and need their own scope decisions, since the PRD's hand requirements sit in the animation stage.
- Cue timing, revision isolation, and reopen rows remain machine-verified. They do not offset the five Fails.
- Decisions 0016 and 0017 stay superseded. The C010, C018 and C021 outcomes all remain visible on the scorecard.
