# 0016. Layer-reveal prepared-art cuts Pass visually; matched 20% timing still needs existing-workflow run

Status: superseded by 0017 and 0018 (the visual Pass in point 1 had no owner review behind it)

Date: 2026-11-11

PRD sections affected: 15, 16, AS-05, AS-11, AN-01

## Context

Decision 0014 failed the C018 prepared-art pilot on source fidelity (stroke-only finals). Decision 0015 / C020 added optional layer-raster reveal in `renderFrame`. Card C021 re-exports the prepared-art first and revised cuts with rasters attached, times the pilot revision on the actual run, and requires the matched existing-workflow revision so the C001 20% active-revision-time target can be computed.

On 2026-11-11 the C021 outside-repo re-run produced new first-cut and revised-cut MP4s under `Documents/Animation Studio/pilot-eval-c021/out/`. Final local frames for scenes 003–005 match the approved `reference.png` stills within the decision 0015 tolerance (mean absolute per-channel error **0**, max channel delta **0**). Last frames of both MP4s show the approved scene 005 composition. Narration stays byte-identical (`AD9C3FC9…584D`). Scene 005 final-frame hash matches across cuts; mid-draw hashes differ. First-cut re-export reproduces the original MP4 hash. Pilot revision hands-on time on the actual run is **0.001** min (~42 ms); revised encode wait is **2.203** min (excluded from the improvement formula).

No editable The Spine animation project (Premiere / After Effects / Animate / scribe) was found under the G.Holmes Designs OneDrive tree for Week 1. Prepared PNG cells and the approved MP4 exist; editable path / reveal project data does not (decision 0003). The matched existing-workflow revision therefore cannot be run from an editable baseline copy without the production reviewer supplying or recovering that project.

## Decision

1. **Pilot visual quality is Pass** for source fidelity and overlapping artwork on the C021 layer-reveal re-exports. Earlier C018 Fail rows stay visible on the scorecard as the historical record and do not override this Pass.
2. **Pilot revision active time and render wait are recorded** from the actual C021 run. They do not alone meet the 20% target.
3. **Do not claim the C001 20% active-revision-time target.** Current-workflow timing remains Pending. A missing matched comparison is not rounded into a Pass.
4. **Do not invent or reconstruct a substitute “current workflow” project solely to manufacture timing.** Per decision 0002, both workflows start from an editable copy of the approved baseline. When that copy is missing for the existing workflow, stop and leave the gate Pending until the owner runs it.
5. **Do not start a second full production project** on this evidence. Prospective full-production timing stays deferred.

## Consequences

- Wave 1 now has still-faithful prepared-art exports and an honest Pending on the matched timing gate.
- Closing the revision-time gate requires one owner-run existing-workflow application of the C001 brief with filled active-time and render-wait rows, then recalculation of improvement %.
- C021 documentation may ship the visual Pass and pilot timing without claiming overall Pass.
