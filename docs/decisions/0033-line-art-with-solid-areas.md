# 0033. Line art with large solid-black areas is still line art

Status: accepted

Date: 2026-11-12

PRD sections affected: 10.2 (stroke extraction pipeline), FR-AS-1; amends decision 0006 §1

## Context

Decision 0006 §1 refuses a sheet when more than 35% of its pixels are ink, so a filled, shaded, or photographic image is not traced. The owner's split Week 1 head layers are ordinary line art (glasses, ear, eye and brow outlines, and a white face) plus solid-black hair, and in 003 and 004 a solid beard. Measured on the layer PNGs (OBS), they sit over that ceiling and under the 10% mid-tone ceiling:

| Layer | Size | Ink | Ink share | Mid-tone share |
| --- | --- | --- | ---: | ---: |
| `004/01-head` | 218×262 | 21,924 / 57,116 | 38.39% | 2.15% (1,228 px) |
| `005/01-head` | 271×246 | 27,024 / 66,666 | 40.54% | 0.19% (124 px) |
| `003/02-head` | 567×589 | 172,494 / 333,963 | 51.65% | 0.16% (530 px) |

Rounded, these are the 38.4%, 40.5% and 51.6% ink shares, and the 2.2%, 0.2% and 0.2% mid-tone shares, named on the card. The proposer refused each with `input.not-line-art`. The torso and arm layers already pass.

A spike that only raised the ink ceiling to 75% let all three through (7, 4 and 12 ink paths; 3 review regions on 003, none on 004 or 005) in under 0.2 s. That spike would also accept the existing solid-rectangle refusal (a 30×30 black square on a 40×40 sheet, 56.25% ink, no strokes). The ceiling alone cannot tell line art with solid areas from a sheet that is only a solid fill.

## Decision

This record amends decision 0006 §1. It does not edit 0006.

1. **Thin line art is unchanged.** Ink at or under 35% of the sheet (`LINE_ART.maxInkFraction`), with mid-tone at or under 10% (`LINE_ART.maxToneFraction`), is still the thin-stroke class. A blank sheet is still `input.no-line-art`. A shaded or photographic sheet (mid-tone over 10%) is still `input.not-line-art`, whether or not it also has strokes.

2. **Line art with solid areas.** Ink over 35% and at or under 75% (`LINE_ART.maxSolidInkFraction`) is accepted when a square opening of radius 3 px (`LINE_ART.solidOpenRadius`) leaves at least 64 ink pixels (`LINE_ART.minSeparateStrokePixels`) that are not 8-connected to the restored solid. Those pixels are thin strokes sitting at least one pixel clear of the solid. A filled rectangle or disk restores its own edge, so it leaves none and stays `input.not-line-art`. Ink over 75% stays `input.not-line-art` even when such strokes are present. The same bytes take the same path.

3. **Same codes.** New refusals under this rule still use `input.not-line-art`. Nothing in the sandbox read list changes. `line-art.js` still imports only `handoff-schema.js`.

4. **Coverage is the existing fill sweeps.** Centerlines do not paint a solid. Decision 0020's fill sweeps are unchanged, including the 1% not-drawn ceiling (`FILL_SWEEP_NOT_DRAWN_THRESHOLD`). The threshold is not loosened.

5. **Evidence in the repository.** `fixtures/solid-line-art/source.png` is original synthetic art: thin outlines plus one solid rectangle of 110×110 px, 37.8% of a 200×160 sheet. `scripts/build-solid-line-art-fixture.mjs` regenerates it. Production artwork is not committed.

6. **Figures to re-check the rule against.** Separate-stroke counts on the three layers, at radius 3, are 268 (`004/01-head`), 287 (`005/01-head`) and 1,783 (`003/02-head`). The minimum of 64 is four times under the smallest of those. A later sheet that falls short of 64 is refused; the count is not lowered to hide it.

## Consequences

- The three head layers propose. This run is owner-supplied artwork, outside CI (OBS):

| Layer | Ink paths | Review regions | Fill sweeps | Not-drawn share | Propose | Sweeps |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `004/01-head` | 7 | 0 | 5 | 0.000439 (0.044%) | 88 ms | 71 ms |
| `005/01-head` | 4 | 0 | 9 | 0.000969 (0.097%) | 81 ms | 63 ms |
| `003/02-head` | 12 | 3 | 21 | 0.002130 (0.213%) | 192 ms | 93 ms |

All three not-drawn shares are under 1%. Path and region counts match the spike. Nothing on these layers was planned, reviewed, or approved.

- A solid fill, a shaded sheet, and a blank sheet stay refused with the same codes as before. A filled shape that was already under 35% ink is still traced, as it was under decision 0006.
- Strokes that merge into the solid are counted as part of it. The Week 1 heads still have separate strokes, in the counts above.
- Out of scope and unchanged: the fill-sweep threshold, brush size and spacing, shading and the 10% mid-tone ceiling, tracing solids as outlines, assembly, draw order, timing, and rendering.
- No new dependency; `docs/licenses.md` is unchanged.
