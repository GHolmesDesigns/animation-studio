# 0067. A dense scene finishes by tracing its longest contours, faster

Status: accepted

Date: 2026-11-24

PRD sections affected: AN-04, 10.5, 15

Cites decisions [0041](0041-c056-wave4-sync-conflict-policy.md), [0047](0047-propose-scene-cues-and-object-words-from-the-narration.md), [0057](0057-dense-scene-lift-options.md), [0058](0058-propose-fewest-density-wipes.md), [0063](0063-consistent-contour-weight.md), [0064](0064-wipe-between-scenes-and-hold.md) and [0066](0066-c093-brightwell-rerun-result.md). It amends one part of 0064 (§5, below). It does not edit 0064 or 0066, and in-scene wipes stay refused (0064 §1 and §5).

## Context

C093 stopped on Brightwell scene 001 (decision 0066): the pen needs 8.61 s and 4.99 s is available. Produce stops at the first refusal, so scenes 002–008 were never fitted. C094 ([#198](https://github.com/GHolmesDesigns/animation-studio/issues/198)) measured, read only, how a dense scene could finish instead. Nothing was merged from the probe. No code, threshold, rule or art changed in this card.

The probe lives outside the repository in `pilot-eval-c094/probe/`. Inputs: C093 run 1's `project.json` (SHA-256 `D2C585BD95F3EDAC7C1A5D82E5C239AC7FFF23B2627B02CB3A8E8C031CB40994`) and plan v3 (SHA-256 `E708F644BF9D26AE19D094F6A37451449F2118BF516EE78E0BF19F8D84FA9FEB`). The probe's own hashes (first 8 hex): `probe.mjs` 12d0df43, `output.json` f37cf483, `output.md` 51692960. It was run twice and the output was byte-identical.

Each option acts only on a scene the fit refuses. A scene that fits is not touched.

## Measured

**Baseline (decisions 0063 and 0064).** Seven of eight scenes do not fit. "Available" is the lesser of 80% of the window and the window less the 21-frame pen lead (not 001) and the 15-frame hold (not 008). "Binds" is the limit that is lower.

| Scene | Window (s) | Need (s) | Available (s) | Need ÷ available | Binds |
| --- | ---: | ---: | ---: | ---: | --- |
| 001 | 6.23 | 8.61 | 4.99 | 1.73 | 80% |
| 002 | 4.70 | 4.89 | 3.50 | 1.40 | hold |
| 003 | 4.33 | 9.70 | 3.13 | 3.09 | hold |
| 004 | 4.23 | 7.96 | 3.03 | 2.62 | hold |
| 005 | 5.27 | 7.71 | 4.07 | 1.90 | hold |
| 006 | 6.80 | 9.36 | 5.44 | 1.72 | 80% |
| 007 | 4.03 | 2.61 | 2.83 | 0.92 | fits |
| 008 | 3.50 | 5.63 | 2.80 | 2.01 | 80% |

**Options that keep the narration's length (39.10 s, 1,173 frames).** Need after the option, in seconds. Every figure is at or under the scene's available time unless marked.

| Scene | Avail. | E | O | S | O+S | E+S |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 001 | 4.99 | 3.36 | 4.98 | 7.22 (no) | 4.96 | 4.12 |
| 002 | 3.50 | 2.97 | 3.50 | 4.07 (no) | 3.44 | 3.44 |
| 003 | 3.13 | 2.61 | 2.96 | 7.94 (no) | 3.09 | 2.29 |
| 004 | 3.03 | 2.42 | 2.97 | 6.84 (no) | 3.01 | 2.02 |
| 005 | 4.07 | 3.87 | 4.01 | 6.49 (no) | 4.01 | 3.22 |
| 006 | 5.44 | 4.51 | 5.35 | 7.86 (no) | 5.29 | 4.63 |
| 007 | 2.83 | 2.61 | 2.61 | 2.61 | 2.61 | 2.61 |
| 008 | 2.80 | 1.93 | 2.80 | 5.38 (no) | 2.77 | 2.63 |
| All 8 fit | | yes | yes | no | yes | yes |

E+O and E+O+S need no layer carried in, because O (or O+S) already fits every scene, so they build the same project as O and O+S. Plan v3 marks no layer `character`, so decision 0058's first tie-break had nothing to keep.

- **E** carries 11 layers across 6 scenes in with the scene wipe. Share of contour length still traced: 001 37.5%, 002 61.4%, 003 19.9%, 004 33.9%, 005 48.4%, 006 53.4%, 008 48.5%.
- **E+S** carries 8 layers across 6 scenes (001 `02-roof-drain`; 002 `23-flowers`; 003 `32-options`, `33-laptop`; 004 `43-install`, `44-raining`; 005 `53-tech`; 006 `64-sidewalk`; 008 `82-cta`, `83-offer`). Traced share: 001 63.5%, 002 87.4%, 003 19.9%, 004 33.9%, 005 48.4%, 006 56.9%, 008 56.9%.
- **O** traces 46–78% of contour length (001 73.2%, 002 78.1%, 003 46.6%, 004 46.3%, 005 61.0%, 006 71.0%, 008 63.7%); 40–122 contours per scene appear instead.
- **O+S** traces 59–92% (001 86.9%, 002 91.8%, 003 62.4%, 004 58.9%, 005 80.3%, 006 88.5%, 008 67.7%); 20–107 contours per scene appear instead.

**Options that lengthen the video (numbers only, not rendered).**

| Option | Video | Silence added | All 8 fit |
| --- | ---: | --- | --- |
| T | 2,144 frames (71.47 s) | 001 4.53 s, 002 1.43, 003 7.80, 004 5.73, 005 4.40, 006 4.90, 008 3.57 | yes |
| T+S | 1,846 frames (61.53 s) | 001 2.80, 002 0.57, 003 5.60, 004 4.33, 005 2.87, 006 3.03, 008 3.23 | yes |
| T45 | 1,323 frames (44.10 s) | 002 1.43, 008 3.57; the cap leaves 27.37 s missing | no |
| T45+S | 1,360 frames (45.33 s) | 001 2.80, 002 0.57, 005 2.87; 16.20 s missing | no |

T45 serves the scenes that need the least silence first. T45 with E or O needs no silence, because E and O fit alone.

## Graded (C087's gates, `--whole-video --reference`)

O, E, E+S and O+S were exported at the narration's length and graded beside the approved cut. The approved cut sets no Pass or Fail. Each report was run twice, byte-identical. First 8 hex of each SHA-256:

| Option | MP4 | `project.json` | `motion-report.json` |
| --- | --- | --- | --- |
| O+S | 0b70f406 | b49e9c9b | 2c2e904a |
| O | b3bcffd1 | d5161c66 | 68159ceb |
| E | e1301131 | 921f092d | a7514af8 |
| E+S | e5ce2266 | 0fa2c871 | 8869366f |

All four: 1,173 frames, whole-video checks Pass (first scene at frame 0, video as long as the narration, every scene has its still, every final frame at SSIM 0.95 or more). Speed p50 and p90 and jumps pass in every scene. What fails:

| Option | Fails |
| --- | --- |
| O+S | Object starts late in 002–008 (23 rows). Median hand height in band where measured: 001 48.8%, 003 46.7%, 005 61.4%, 007 62.2% |
| O | The same 23 start rows. Hand height 43.9%, 43.8%, 60.0%, 62.2% |
| E | 001 median hand height 37.8% (`04-sidwalk-flowers`, 95 frames) is under the 43% band. Late starts in 002–008 (13 rows) |
| E+S | Late starts in 002–008 (14 rows). Hand height 44.3%, 61.1%, 53.3%, 62.2% |

The late starts are not caused by the option. Under decision 0064 the pen waits 21 frames after the incoming wipe, and the plan sets each scene's cue at its opening word, so the first object starts 20–27 frames after the word against decision 0041's 15. Scene 007, which no option touches, fails the same row (+24 and +58 frames). Scene 001 has no lead and passes. Scenes 002, 004, 006 and 008 read 0% drawing share and "—" hand height in the report though frames show the hand drawing. Those rows are report only (decision 0045) and were not investigated.

Probe notes the build card must handle:

- **Scene 007's pen delay.** Its first pen stroke starts at tick 8, so produce's delay is 412 ticks. `delayScenePlayback` refuses a delay that is not a whole frame. The probe rounded it up to 420. Produce has not reached 007 yet and would stop there.
- **How the probe applied the options.** It wrote each refused scene's stroke timing directly (`schedulePacedDrawing` on the kept strokes, long contours scaled for S). A layer carried in by E appears at the scene's first frame, not through a wipe. A contour that leaves the pen appears when its layer finishes, at zero duration. How these look to a viewer was not judged.

**C065 and C067 regression plans.** Under O+S a scene the fit accepts is not touched, and the C065 and C067 scenes all fit, so their project and MP4 are expected to stay byte-identical. This was not run: those plans' run folders are not on disk. The build card runs both plans and records the result.

## Decision

1. **The owner chose O+S.** When the paced fit refuses a scene as `duration.too-dense`, produce does not stop. It leaves contours off the pen, shortest first, until the scene fits, never removing a layer's longest contour. Contours longer than 150 px may draw at up to 11,400 px/s. Lifts and shorter contours stay at 5,700 px/s. A contour that leaves the pen appears when its layer finishes, at one weight (decision 0063). A scene that fits is not touched.
2. **Produce still stops by name** when even this cannot fit the scene, and it still never adds an in-scene wipe, fade or pop.
3. **The video stays the narration's length (decision 0047).** T and T45 were not chosen, so decision 0047 is not superseded, and the owner has not been asked whether Bulb & Board's voiceover may carry added silence.
4. **Amends decision 0064 §5 only.** A scene that cannot finish its pen and still leave the hold no longer stops the run until the contour trace and the faster ceiling have been tried. 0064 §1–§4 and §6 are unchanged.
5. **The build card changes** the paced fit and produce to apply O+S to a refused scene, the 0066 stop (now only when O+S cannot fit), and scene 007's non-frame pen delay. It records again any C065 or C067 baseline that moves. It does not change a gate, a threshold, the 80% share, the 15-frame wipe or hold, or Brightwell's art.
6. **Not chosen, still measured:** E (fails 001 hand height), O alone, E+S and the T options. In-scene wipes stay refused.

## Consequences

- Brightwell can produce a cut at the narration's length. Under O+S 59–92% of each refused scene's contour length is drawn by the pen. The rest appears when its layer finishes.
- Late object starts after the 21-frame pen lead fail in every scene after 001, including untouched 007. The Brightwell re-run will not Pass until the lead, the cue placement or decision 0041's 15 frames is settled. That is a separate decision, not made here.
- Speed p90 reached 10,360 px/s in 003 and passed. Decision 0057 saw a speed p50 fail on Week 1's 007. Week 1 under decision 0064 has not been re-measured with S.

## Not verified

- How a viewer sees O+S: the instant appearance of contours, and the 1,173-frame export's look. Whether Bulb & Board would accept it.
- That the C065 and C067 plans stay byte-identical (inputs not on disk).
- The 0% drawing share rows in 002, 004, 006 and 008.
