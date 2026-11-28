# 0069. Cue each scene 21 frames before its opening word, and hold scene-wipe layers until the word

Status: accepted

Date: 2026-11-24

PRD sections affected: AN-04, FR-AU-3

Cites decisions [0041](0041-c056-wave4-sync-conflict-policy.md), [0045](0045-wave4-pen-waits-and-narration-pacing-reported.md), [0047](0047-propose-scene-cues-and-object-words-from-the-narration.md), [0063](0063-consistent-contour-weight.md), [0064](0064-wipe-between-scenes-and-hold.md), [0067](0067-dense-scene-finish-trace-longest-faster.md) and [0068](0068-c096-brightwell-rerun-2-result.md). It amends two parts of earlier decisions (0047 §2 and 0064 §2, below). It does not change 0041, 0045, 0063, 0067 or 0068, and it does not reopen in-scene wipes.

## Context

C096 produced Brightwell under 0067 and the report failed 23 object-start rows in scenes 002–008 (decision 0068). Under 0064 the pen waits 21 frames after the incoming scene wipe (the 15-frame wipe plus a 6-frame lift), and decision 0047 §2 cues each scene at its opening word. The first drawn object therefore starts 21–29 frames after its word, against 0041's 15. Later objects on the same word start after the pen has drawn the ones before. In 001 the pen is busy at the word, so the report calls those pen waits (0045). In 002–008 the pen is idle at the word, so the report grades them and they fail.

C097 ([#204](https://github.com/GHolmesDesigns/animation-studio/issues/204)) measured, read only, how to clear them. Nothing was merged from the probe. No code, threshold, rule or art changed in this card.

The probe lives outside the repository in `pilot-eval-c097/probe/`. Inputs: C096 run 1's `project.json` (SHA-256 `8E61070232114DABBA9956E318AA6BF162CE0B587971676225B116D898EA445B`) and plan v3 (`E708F644BF9D26AE19D094F6A37451449F2118BF516EE78E0BF19F8D84FA9FEB`). The probe replays produce's fit stage in memory from C093 run 1's saved project, which is C096's project before any scene was fitted. Its baseline replay reproduces C096's `project.json` byte for byte. The probe scores each option with the report's own pen-busy test and 15-frame gate. First 8 hex of its hashes: `probe.mjs` e9e7e4d8, `output.json` f75aeaff, `output.md` 2e31a8f9. It was run twice and the output is byte-identical, and so are the B6, B10 and B15 projects.

## Measured

Full per-object tables, per-scene hold and pen time, and the export grades are in the scorecard section "Wave 8 start rule options (C097)". In short, on the 28 object rows of C096's cut:

| Option | Start rows failing | Pen waits | Moves in the project | What remains |
| --- | ---: | ---: | --- | --- |
| Baseline | 23 | 2 | nothing | 23 late rows in 002–008 |
| A. Cue each scene 21 frames before its opening word | 3 | 18 | cues in 7 scenes | the 3 scene-wipe layers (004, 005, 007) start 19, 17 and 21 frames early |
| B6, B10, B15. Pen enters after 6, 10 or 15 frames | 15, 17, 22 | 2 | pen timing in every scene | later objects on the same word still fail |
| C. The lead counts as a pen wait | 0 | 25 | nothing (same hash) | the rows are not graded, including each scene's first object, 21–29 frames late |
| D. 15 + 21 frames for the first object after a wipe | 16 | 2 | nothing (same hash) | later objects on the same word still fail |
| A+C, A+D | 3 | 18 | as A | the 3 early scene-wipe layers |
| B+C | 0 | 25 | as B | cleared only by not grading |
| **A+L** | **0** | **18** | **as A, plus scene-wipe layers appear at the word** | **none predicted** |

A+L is A with each scene-wipe layer held until the word instead of riding the wipe. Today's rules cannot build it, so it was not exported. It is a prediction from the probe.

- **A needs no scene to stop.** Every scene fits. The scene windows equal the distances between opening words, except 001 (6.23 s becomes 5.53 s, so it traces 79.9% of its contour length instead of 86.9%) and 008 (3.50 s becomes 4.20 s, 67.7% becomes 76.9%).
- **A's cost to the narration.** The wipe starts 21 frames before each scene's word, so the last words of the previous scene are spoken as its picture wipes away: 003 "You", 004 "needs.", 005 "a week.", 006 "leaks.", 007 "drain.", 008 "is free." Decision 0047 §2 keeps a cue from falling before the previous sentence ends.
- **B** gives scenes more pen time (002 traces 97.3% at B6 against 91.8%) and fits every scene, but the pen draws while the wipe is still showing, which amends 0064 §3–§4, and it clears no row without C.

Graded with C087's gates (`--whole-video --reference`), exported at 1,173 frames, whole-video checks Pass:

| Export | Scenes Pass / Fail | Start rows failing | Other graded gates failing | MP4 | `motion-report.json` |
| --- | --- | ---: | --- | --- | --- |
| A | 5 / 3 | 3 | none | 9d35624d | 8414fe65 |
| B6 | 1 / 7 | 15 | none | 5b238daa | afb60165 |
| B10 | 1 / 7 | 17 | 005 median hand height 66.8% (band 43–66%) | a0b09ad4 | 545e80bd |
| B15 | 1 / 7 | 22 | none | c7594314 | 49ef88cf |

C and the other C-based options change only how the report classifies rows, so their cut is C096's (MP4 `6263f281`). The approved cut sets no Pass or Fail. A's prediction held: of 30 rows, 3 started one frame off the probe's figure and no result differed. B's exports differed from the prediction by up to 8 frames on 9 rows (B6), 5 (B10) and 3 (B15), and the totals matched.

**The 0% drawing-share rows.** The report reads 0% drawing share, no hand-on-screen share and no hand height in 002, 004, 006 and 008. The cause is the report, not the plan, the wipe layers or the hand mask. Its coverage curve divides each frame's ink by the fullest frame with no hand. In those four scenes the fullest hand-free frame is scene frame 0 itself, which still shows the previous scene's finished picture at the start of the incoming wipe (ink 32,418, 37,697, 30,259 and 31,315). The scene's own later hand-free frames have less ink. Coverage is 100% at frame 0, so drawing starts and ends on the same frame and the share is 0. In 001, 003, 005 and 007 the scene's own picture has more ink, and the share reads 80.7%, 87.7%, 89.9% and 82.6%. Run with the report's own functions, this reproduces all eight figures. A fix is not made here.

**C065 and C067 plans.** Their run folders are not on disk (only the card files), so byte-identity could not be checked. Under A+L the scene cues move, so their projects and cuts would change in any case, and the build card records new baselines.

## Decision

1. **The owner chose A+L.** Each scene after the first is cued 21 frames (420 ticks: the 15-frame wipe and the 6-frame lift) before its opening word, so the pen's first stroke lands on the word. The first scene stays at frame 0. This amends decision 0047 §2, which kept a cue from falling before the previous sentence ends. A cue the plan sets by `cueWord` or `cueTicks` is still used as written.
2. **A scene-wipe layer first shows at the word.** It no longer shows from the scene's first frame to be carried in by the wipe. This amends decision 0064 §2. It has no wipe, fade or pop of its own. How the renderer holds it back is for the build card.
3. **Unchanged.** The 15-frame scene wipe with the pen off, the 21-frame pen lead, the 15-frame hold before the next wipe, the 80% share, decision 0041's 15 frames, decision 0045's pen waits, decision 0067's dense finish, decision 0063, and the video's length (decision 0047). Report and gates are not changed. C and D were not chosen, so the report's classification stays.
4. **The build card changes** produce's cue placement, the window arithmetic the fit uses (so the first scene's window is 21 frames shorter and the last scene's 21 frames longer), and how a scene-wipe layer is held until its cue. It records again the baselines that move: the C065 and C067 plans if their inputs can be found, and a Brightwell run. It changes no gate, threshold, the 80% share, or the 15-frame wipe and hold.
5. **If the only way to hold a scene-wipe layer back is an in-scene wipe, fade or pop,** the build card stops and returns to the owner. In-scene wipes, fades and pops stay refused (0058, 0064 §1). A alone is the measured fallback: it clears 20 of the 23 rows, and the 3 scene-wipe layers (004, 005, 007) remain 17–21 frames early.
6. **Not chosen, still measured:** A alone, B (6, 10, 15), C, D and their combinations.

## Consequences

- If the build holds, Brightwell's 28 object rows read 12 passes and 18 pen waits and no failure. This is predicted from A's export plus the 21-frame hold of the three layers. It is not exported.
- The last 1–2 words of the previous scene are spoken while its picture wipes away, in six of the seven scene changes. Whether that reads well is for the owner to judge on the re-run.
- Scene 001 traces less of its contour length (79.9%) and more of its contours appear when their layers finish.
- The 0% drawing-share rows stay in the report until a separate card fixes how the report measures the first frames of a scene.
- The re-run after the build card is the first check of the whole result, including the held scene-wipe layers.

## Not verified

- A+L itself. The scene-wipe layers' hold is a prediction, not an export. A's export confirms the timing it rests on.
- How the cut looks, and whether Bulb & Board would accept the earlier wipe and the held layers.
- That the C065 and C067 plans stay byte-identical (inputs not on disk). They are expected to change, as the cues move.
- MP4 repeatability. Each export ran once. The probe ran twice.
