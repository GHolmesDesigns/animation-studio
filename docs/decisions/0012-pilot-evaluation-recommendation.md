# 0012. Fail the full-sample pilot for a second trial; run a narrower prepared-art pilot next

Status: accepted

Date: 2026-11-10

PRD sections affected: 15, 16, AS-05, AS-11, AN-01

## Context

Card C010 asks the studio to finish the selected The Spine Week 1 explainer, apply the C001 revision brief in both workflows, score both cuts, and recommend a second project, a targeted retest, or a narrower pilot using prepared art.

C002–C009 delivered the local handoff, proposal, edit, project, cue, freeze, and export path on fixtures. On 2026-11-10 the production sample was run through the same preparation and proposal tools. Scenes 003–005 prepared from the Week 1 PSD. Real `005a.png` (1913×969) proposed **812** paths with **707** review-required strokes and **421** unresolved regions; `approve()` refused with `approve.unresolved-review`. Prepared component PNGs also produced hundreds of review regions. The synthetic fixture still proposes **6** paths and **2** regions. The approved narration handoff WAV was not on disk; an MP4-extracted excerpt matched the duration but not the recorded handoff hash. No pilot first-cut or revised MP4 was produced, and the existing-workflow matched revision was not timed.

## Decision

1. **Overall pilot result for the production sample is Fail.** Failed path-quality gates and missing first/revised outputs stay visible on `docs/pilot/comparison-scorecard.md` and do not count as a pass. The C001 20% active-revision-time target is not met because both revision active-time totals remain missing.
2. **Do not start a second full production project on that evidence.** A second project would repeat the same path-review bottleneck without proving revision-time savings.
3. **Next evidence step: a narrower pilot using prepared art.** Use authored or fixture-scale stroke plans (already proven by C005–C009 mechanics) to complete freeze, narrated export, the exact revision brief, and the matched active-time / render-wait comparison against the current workflow.
4. **Targeted retest of path extraction stays separate.** Retest real flattened art only after the proposal review load on production ink is reduced to a number an animator can clear in a single sitting. That retest does not replace the narrower revision-time pilot.

## Consequences

- Wave 1 closes the production-sample evaluation with a documented Fail and an explicit next trial shape.
- Preview/export parity and project reopen evidence from fixtures remain valid for the narrower pilot; they are not re-litigated here.
- Decision 0002's matched revision comparison remains the first timing gate once prepared-art cuts exist in both workflows.
- General-availability, customer beta, and studio-wide savings claims stay out of scope.
