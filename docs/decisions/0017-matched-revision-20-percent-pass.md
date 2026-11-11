# 0017. Matched revision comparison meets the 20% active-time target

Status: superseded by 0018 (the overall Pass was withdrawn because no owner review of the C021 renders took place; the 99.98% timing measurement stands)

Date: 2026-11-11

PRD sections affected: 15, 16, AS-05, AS-11, AN-01

Supersedes decision 0016 on the overall matched-timing result (visual Pass from 0016 stands).

## Context

Decision 0016 recorded C021 layer-reveal prepared-art cuts as source-fidelity Pass and left the C001 20% gate Pending until the existing-workflow revision was owner-timed. On 2026-11-11 the production reviewer (Garnie Holmes) reported that applying the C001 brief once in the current The Spine workflow takes **5** hands-on minutes as a single sitting (segments not stopwatched separately). Pilot revision active time on the actual C021 run remains **0.001** minutes. No separate current-workflow render wait was reported; it is recorded as **0** and stays outside the improvement formula.

```text
improvement % = (5 − 0.001) / 5 × 100 = 99.98%
```

That is above the approved 20% target without rounding a miss into a Pass. Pilot quality rows for the cuts under comparison remain Pass. Current-workflow quality rows are Pass on the owner-run revision of the approved baseline (same brief; final stacking unchanged).

## Decision

1. **Overall matched revision result is Pass.** Measured improvement is **99.98%** less active revision time versus the current workflow’s 5-minute sitting.
2. **Render wait stays excluded** from the formula. Pilot revised encode wait remains 2.203 min; current-workflow render wait is 0 (none reported).
3. **Do not start a second full production project** solely from this revision-time Pass. Prospective full-production timing stays deferred per decision 0002.
4. Decision 0016’s warning against inventing a substitute project stands; this Pass uses the owner’s actual current-workflow sitting, not a reconstructed Premiere project.

## Consequences

- Wave 1’s first revision-time gate is closed with an honest Pass.
- The scorecard keeps the C018 stroke-only Fail and C010 production-sample Fail visible as history.
- Next real project still supplies the first trustworthy combined production and revision measurement.
