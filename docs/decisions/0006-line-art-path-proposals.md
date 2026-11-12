# 0006. Propose editable centerline paths for flattened line art, and keep proposals apart from approved plans

Status: accepted

Date: 2026-11-10

PRD sections affected: 10.2 (stroke extraction pipeline), FR-AS-1, FR-AS-2, AS-05, R1, R12

## Context

Card C004 asks for an editable starting point for the pilot's flattened line-art input (`005a.png`: the character, laptop, desk and overlapping loose cards in one transparent PNG, per the pilot manifest). Decision 0003 left `paths` empty and said a later step would supply them in the same scene format; decision 0004 repeated that C004 supplies authored paths and draw order. The PRD's pipeline (10.2) names skeletonization and centerline tracing for ink, and its candidate tracers need a license check (potrace is GPL, risk R12).

A flat drawing does not say which of three strokes meeting at a point continues through it. Where one card passes behind another, the hidden part of the back card's outline is simply absent. Choosing silently there would give the animator a plan that looks finished and is wrong.

## Decision

1. **One supported input class.** An 8-bit RGB or RGBA, non-interlaced PNG of dark ink strokes (luminance at most 128, alpha at least 128) on a transparent or light (luminance at least 200) background. Anything else is refused with a stable code and a plain message: `input.unsupported-type` (not a PNG), `input.unsupported-format` (16-bit, palette, grayscale or interlaced), `input.not-line-art` (more than 35% ink, or more than 10% mid-tone, so filled, shaded or photographic), `input.no-line-art`, `input.too-large`, `input.too-complex`, `input.corrupt`, `processing.timeout`, `processing.failed`. Photographic tracing, shading extraction, generative AI and raster reveal stay out of scope.
2. **Method, with no new dependency.** Zhang-Suen thinning to one-pixel centerlines, a pixel graph read from the skeleton (ends, plain stroke, junctions), spur pruning (terminal branches shorter than two stroke widths, at least 4 px), Douglas-Peucker simplification at 0.5 px, and closed-loop handling. Strokes are cut at junctions rather than merged across them. Coordinates are pixel centres. The proposed draw order is reading order (top to bottom, then left to right); it is a proposal, not an approved order. The output is deterministic. This is an original implementation; no tracer was added, so `docs/licenses.md` is unchanged and the potrace (GPL) question does not arise.
3. **Same editable scene format.** The proposal is a prepared-scene handoff (`handoff.json`, schema version 1): one raster layer holding the source, polyline `ink` paths with the `ink.primary` color role (the measured ink color), and a draw order that names every path once. The existing importer opens it, so prepared artwork and a proposed trace are one scene model (decision 0001, item 2). The source still stays beside it as `source.png`, byte for byte, and is the scene's reference.
4. **Review state is separate and explicit.** `proposal.json` beside the handoff records `status` (`review-required` or `ready-for-review`), `approved: false`, the source's SHA-256, per-path review state, and the review regions. Every place where three or more strokes meet is a region: three is a `t-junction` (an outline passing behind another, or a shared contour), four or more a `crossing`. Each stroke that touches a region is marked `required`. Nothing is resolved by default.
5. **Approval is a separate step.** `ProposalSession` keeps the open proposal and the approved plan as different values. `approve()` is refused while any region is unresolved (each is named), and when there is no proposal because the input was unsupported or processing failed. Regions are resolved one at a time with `resolveRegion(id, note)`. A proposal file that claims `approved: true`, a source image that no longer matches the recorded hash, or review state that disagrees with the scene is refused when opened. A failed open or failed proposal leaves the open proposal, its review progress and the approved plan untouched. Approval is held in the session; persisting an approved plan and editing strokes belong to the stroke-editing cards.
6. **Untrusted media.** Before decoding, the file must be a regular file of at most 25 MiB, a PNG, 8-bit RGB or RGBA, at most 8000 px on a side and 16 million pixels, so the decoded size is bounded by the header; the decoder also caps inflation at the size the header declares. Decoding and analysis run in a separate Node process started with the permission model (`--permission`, or `--experimental-permission` on Node 22): it may read only the worker's own source files, and has no write, child-process, worker, addon or WASI permission. The parent passes the image on stdin, sets a 60-second timeout, a 768 MB heap limit and a 32 MB output cap, gives the child no environment beyond what Windows needs to start a process, and validates the child's answer (shape, finite in-bounds coordinates, ids, limits) as untrusted input before it builds the scene. The scene then goes through `validateManifest` and the importer before the output is kept. Node's permission model does not restrict network access; the worker opens none, and a stronger boundary (container or seccomp, no network namespace) belongs to the deployed media worker in the technical blueprint.
7. **Evidence input.** The pilot artwork is studio-owned and is not committed. `fixtures/flattened-line-art/source.png` is original synthetic art (a desk edge, a laptop outline, two cards where the front card hides part of the back card's outline), regenerated by `scripts/build-flattened-line-art-fixture.mjs`. `node scripts/propose-paths.mjs <line-art.png> --out <new-folder>` runs the same flow on real art, such as `005a.png`.

## Consequences

- An animator gets editable polyline paths for the fixture, the source beside them, and the two places where the front card hides the back card's outline marked as requiring review. Shapes that do not touch another stroke carry no review state.
- Skeleton ends retract by up to half a stroke width, and thick corners are cut by about a pixel. A crossing of two diagonal strokes can be reported as two nearby T-junctions rather than one four-way crossing, with a short stroke between them. Both over-flag rather than hide an open question; merging them is a refinement for the stroke editor.
- Strokes thinner than about two pixels, dotted lines, and hatching are not traced reliably. Specks and spurs are dropped and counted in `proposal.stats`.
- The pilot's real `005a.png` (recorded as 1913×969 in decision 0004) has not been run through this card in the repository, because the artwork stays outside it. The synthetic fixture and an anti-aliased 1913×969 stress image were used instead; run the command above on the real file before relying on the result.
- `proposal.json` is local state the user could edit. The checks above stop a proposal from being opened as approved or against a different image; they are not a defense against a user who rewrites both the review state and the scene.
- Stack unchanged from 0003: plain ES modules with JSDoc types and `node --test`. The TypeScript port decided there now also covers these modules.

## Addendum (C019) — cut the review load on real flattened art

Date: 2026-11-11

### Cause on real `005a.png` (owner-run measurement)

Before this change, `005a.png` (1913×969) produced **812** paths, **707** review-required strokes and **421** unresolved regions (**401** `t-junction`, **20** `crossing`) in about **250 ms** of analysis. Stroke width ≈ 4.6 px.

| Cause (OBS) | Count / note |
| --- | --- |
| Regions within 4 px of another (split crossings / micro-bridges) | 55 pairs |
| Regions within 8 px of another | 173 pairs |
| Regions that fall into a multi-junction proximity cluster at 3× stroke width | 277 of 421 (55 clusters); largest cluster 59 |
| Isolated singles at 3× stroke width | 144 |
| Short junction–junction bridges (< ~3× stroke width) on the raw skeleton | 315 |
| Spurs pruned under the old 2×-width rule | 45 |

Most of the load is dense skeleton noise on thick / anti-aliased ink (clustered T-junctions and short bridges), not 421 separate artistic questions. Genuinely separated T-junctions (card-overlap style) are a minority.

### Change

Without changing the input class, sandbox, error codes, or approval gates:

1. Morphological open/close (1 px) on sheets ≥ 500 000 pixels before thinning, to reduce anti-aliased fringe nubs.
2. Spur pruning at **3×** stroke width (was 2×), more rounds.
3. Heal junction–junction bridges shorter than **4.5×** stroke width.
4. Merge review regions whose centres lie within **4×** stroke width into one region (split diagonal crossings and dense clusters become one site).

Separated real T-junctions on the synthetic fixture (≈ 44 px apart) stay as two regions. `approve()` still refuses while any region is unresolved.

### After (owner-run, same `005a.png` and prepared components)

| Input | Paths | Review-required paths | Regions (by reason) | Wall time (`proposePaths`) |
| --- | ---: | ---: | --- | ---: |
| `005a.png` before | 812 | 707 | 421 (401 t-junction, 20 crossing) | ~250 ms analysis / ~0.4 s propose |
| `005a.png` after | 227 | 87 | **38** (38 t-junction) | **414 ms** propose |
| `005b.png` after | 140 | 59 | 27 (27 t-junction) | 153 ms |
| `005c.png` after | 181 | 140 | 71 (56 t-junction, 15 crossing) | 108 ms |
| `005d.png` after | 32 | 3 | 1 (1 t-junction) | 90 ms |
| Synthetic fixture | 6 | 3 | 2 (unchanged) | — |
| `fixtures/junction-stress` | — | — | ≤ 3 after; ≥ 10 under legacy tuning | — |

`approve()` after resolving all 38 regions on `005a` succeeds. No production artwork was added to the repository. Reviewer threshold used: the card’s proposed **40** regions / **30** minutes (no confirming comment on the issue before build). Machine resolve+approve of the 38 regions is sub-second; a human clearing pass at ≤ 40 regions remains an owner-timed sitting.

## Addendum (C026) — draw a proposal in a person’s order

Date: 2026-11-11

This addendum replaces the draw-order sentence in item 2. Path finding, review regions, the input class, the sandbox, the limits and the error codes are unchanged. The proposal method recorded on new files is `zhang-suen-centerline` version **2**.

### Ordering rule

Path ids and review regions are still assigned from the previous reading-order sort, so a path keeps its id and its flags. A later pass then sets the draw order and may reverse a path. Only order and direction change.

1. **Group by shape.** Paths that share a skeleton junction, or whose polylines come within **1 px**, form one group. Touch is transitive. A group is drawn completely before the next group starts. Grouping does not merge or split the paths.
2. **Band rule.** A group’s box is the axis-aligned bounds of its points. Sort groups by the top of the box, then the left, then the smallest path id. The first group opens a band and is that band’s anchor. A later group joins the open band when its top is strictly above the anchor’s bottom; otherwise it opens the next band. The anchor does not change when later groups join, so a tall neighbour cannot pull the following row into the band. Bands are drawn top to bottom. Inside a band, groups are ordered by the left of the box, then the top, then the smallest path id.
3. **Inside a group.** The first path is the one with the top-left-most end (smallest y, then smallest x, then path id). Each next path is the one whose nearer end is closest to where the pen stopped. A tie uses that end’s y, then its x, then the path id. An open path is reversed when the nearer end is not its current start. A closed contour’s ends are its vertices. It starts at the chosen vertex and runs **clockwise** on the page (positive shoelace area, y increasing downward). The pen finishes an open path at its far end and a closed contour back at its start.
4. **Pen travel.** `proposal.stats.penTravel` is the sum of the straight-line distances from each stroke’s end to the next stroke’s start, in pixels, rounded to a hundredth. One path reports 0. The figure is the travel of this order. It is not an approval.

Reorder, reverse and replace still apply to this order, and `approve()` is still refused while any region is unresolved.

### Pen travel on the real scene 005 layers

Measured locally on the prepared layers outside the repository (not part of CI). `005a.png` matches the pilot manifest SHA-256 `DF0CAE9DC2F50D21517227D1F9D6FF5394B2A18B9ADAB80EB70B9E7765F87761`. “Before” is the draw order this card replaced (reading order of each path, original direction). Region counts match the C019 addendum.

| Layer | Paths | Regions | Before (px) | After (px) | Reduction |
| --- | ---: | --- | ---: | ---: | ---: |
| `005a.png` | 227 | 38 (38 t-junction) | 115322.11 | 37129.97 | **67.8%** |
| `005b.png` | 140 | 27 (27 t-junction) | 26157.69 | 12204.94 | **53.3%** |
| `005c.png` | 181 | 71 (56 t-junction, 15 crossing) | 11347.56 | 6311.51 | **44.4%** |
| `005d.png` | 32 | 1 (1 t-junction) | 3236.70 | 2315.36 | **28.5%** |

The card proposed at least **50%** less travel on each layer. No issue comment changed that number before the build. **005a** (67.8%) and **005b** (53.3%) meet 50%. **005c** (44.4%) and **005d** (28.5%) do not. On 2026-11-11 the owner accepted these four measured reductions as the agreed result for this card: **67.8%**, **53.3%**, **44.4%**, and **28.5%**.

`005d` is a grid of separate closed boxes plus a few long strokes. Those boxes do not touch, so each one is its own group and reading order keeps the long hops between columns. Ordering the same paths by nearer end with no band constraint, which is the most travel this card’s nearest-end step can remove, still leaves **1691.39 px** (47.7% under 3236.70). The 50% line is 1618.35 px. The gap is the closed boxes: the pen returns to the corner it started from, so a hop cannot be shorter than the gap between the chosen corners. No production artwork was added to the repository.

