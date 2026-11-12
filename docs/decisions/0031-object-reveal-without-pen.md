# 0031. Reveal background objects without the pen

Status: accepted

Date: 2026-11-12

PRD sections affected: AN-02 (subset), AN-04, FR-AN-1; refines decision 0020 §3 and decision 0024 C036

## Context

C029 scenes hold 161,000–226,000 px of path in windows of about 10 seconds. At the C036 pace ceiling the pen cannot draw all of it within 65% of a window. Dense background art needs a fast wipe, fade, or pop so the pen can stay on the character line work, while the final still and occlusion rules stay unchanged.

## Decision

1. **Reveal on the object cue.** Schema 4 adds `reveal` on each object cue: `{ mode, direction, durationTicks }`. Modes are `draw` (default, current pen behaviour), `wipe`, `fade`, and `pop`. Wipe requires `direction` of `left-to-right`, `right-to-left`, `top-down`, or `bottom-up`; other modes store `direction: null`. `durationTicks` is a positive multiple of one frame.
2. **Default duration.** The default reveal duration is `DEFAULT_REVEAL_DURATION_FRAMES` = 15 frames (0.5 s at 30 fps, 300 ticks). Migrated schema 3 / 2 / 1 projects set every object to `draw` with that default duration stored but unused while mode is `draw`.
3. **No pen during non-pen reveals.** While a wipe, fade, or pop span is active, `renderFrame` does not composite the pen (or hand, after C039). The pen returns for the next drawn object through the existing lift travel.
4. **Occlusion holds.** Decision 0020 §3 still applies: a lower layer's pixels stay hidden wherever an upper layer is fully opaque in the final still. The final frame hash is identical whether an object draws or reveals.
5. **Paced fit.** C036's paced fit counts each non-pen object at its `reveal.durationTicks` and schedules only `draw` objects under the tip-speed ceiling. Reveal→draw gaps use at least `PACED_MIN_LIFT_TICKS`.
6. **Determinism.** Wipe fronts and fade coverage use integer or fixed-rational math (`floor` / `ceil` of `width|height * elapsed / duration`, `elapsed / duration` for fade). No wall-clock time.
7. **Interfaces.** `ProjectSession.setObjectReveal` and `scripts/set-object-reveal.mjs` set modes. Freeze snapshots carry the reveal settings. Preview and export read the same timeline `reveals` list.

## Consequences

- Projects move to schemaVersion 4; older documents open through a forward migration.
- Operators choose which objects reveal; C040 will set backgrounds on scenes 003–005.
- Slide, scale, exits, easing, and a studio page control stay out of scope.
