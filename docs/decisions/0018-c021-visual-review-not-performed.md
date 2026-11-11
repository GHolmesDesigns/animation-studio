# 0018. C021 visual rows were scored without owner review; overall pilot result returns to Pending

Status: accepted (its Pending rows were resolved as Fail by 0019)

Date: 2026-11-11

PRD sections affected: 15, 16, AS-05, AS-11, AN-01

Supersedes decision 0017 (overall result) and decision 0016 (point 1, pilot visual quality Pass).

## Context

Decision 0014 recorded the production reviewer's (Garnie Holmes) visual review of the C018 stroke-only MP4s as a Fail. After that, the C021 layer-reveal re-exports were scored Pass on the scorecard's visual rows in decisions 0016 and 0017. The evidence cited for those Passes was automated: final frames compared with the approved stills (mean absolute error 0, maximum channel delta 0), matching last-frame hashes, and narration byte-identity.

On 2026-11-11 the reviewer stated that they never reviewed the rendered C021 files after the C018 Fail. The scorecard's own rule says a `Pass` requires the named reviewer, and decision 0015 said a source-fidelity Pass depends on the owner reviewing the re-exports ("the scorecard update stays an owner step"). That review did not happen, so those Passes had no reviewer behind them. This was a documentation error, not a change in the measured data.

## Decision

1. **The pilot's reviewer-judged rows are `Pending`**: source fidelity, path direction, path and pass order, pen lifts, and overlapping artwork. The automated measurements stay on the scorecard as supporting evidence. They do not substitute for the reviewer.
2. **The overall pilot result is `Pending`**, not Pass. Decision 0017's overall Pass is withdrawn. Per the scorecard rules, a `Pending` row keeps the overall result `Pending`.
3. **The measured timing stands.** The current workflow's 5-minute sitting (reported by the reviewer) and the pilot's 0.001 minutes give a 99.98% reduction in active revision time against the 20% target. That is a recorded measurement, not a quality verdict, and it does not alone close the gate.
4. **Closing the gate requires the reviewer to watch the C021 first-cut and revised-cut MP4s** (`pilot-eval-c021/out/`) and score each reviewer-judged row Pass or Fail with notes. A Fail stays visible and is not rounded up.
5. **The C018 Fail stays on record.** Nothing in this decision treats it as overridden.
6. **The `CHANGELOG.md` entry for 0.14.1 is historical and stays as released.** It says the scorecard records source-fidelity Pass; this decision corrects that statement. Do not edit released changelog entries.
7. **Do not start a second full production project** on this evidence. Prospective full-production timing stays deferred per decision 0002.

## Consequences

- Wave 1's first revision-time gate is not closed. The timing half is measured; the quality half awaits the reviewer.
- Documentation no longer says a visual review took place when it did not.
- Any later Pass on these rows must name the review: date, files watched, and the reviewer's result.
- The cue timing, revision isolation, and reopen rows rest on frame counts and hashes. They remain recorded as machine-verified until the reviewer decides whether that is enough.
