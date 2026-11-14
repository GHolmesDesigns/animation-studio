# Sync targets (Wave 4)

Issue: [C050 - Score when each object starts against the approved cut](https://github.com/GHolmesDesigns/animation-studio/issues/106)

These rows are the pass/fail authority for object-start sync. The owner approves this table once in the C050 pull request. Later cards (especially C055) treat a Fail here as the acceptance evidence they must clear.

Machine-readable copy: `src/motion-report/sync-targets.js`.

## Gate

| Setting | Value |
| --- | --- |
| Pass when \|video start − approved start\| ≤ | **15 frames** (0.5 s at 30 fps) |
| Edge band around other layers | **4 px** at 480×270 analysis |
| Minimum measured pixels | **100** (below this: too small to measure, not gated) |
| Onset | 5% of peak reveal share, walking back from the 50% frame on a 5-frame sustained curve |

## Blank page clears (approved excerpt)

Measured by `scripts/motion-report.mjs` on the Week 1 baseline excerpt. Object starts use the page-clear window, not the narration cue alone.

| Blank run (inclusive) |
| ---: |
| 27–39 |
| 381–394 |
| 702–719 |
| 971–985 |

## Approved object starts

Absolute frames on the approved excerpt (narration time), measured by the same command on 2026-11-14. The 5% reveal frame is the start.

### Scene 003

| Object | Approved start | Gated | Notes |
| --- | ---: | --- | --- |
| `06-screen-windows` | 42 | No | Approved cut draws this before the head; Wave 3 character-first keeps precedence (decision 0032). |
| `02-head` | 104 | Yes | |
| `04-torso` | 115 | Yes | |
| `10-chair-desk` | 117 | Yes | |
| `07-laptop` | 122 | Yes | |
| `05-arms-hands` | 160 | Yes | |
| `20-shelf-plant-mug` | 200 | Yes | |
| `30-whiteboard` | — | No | Too small to measure after the edge band. |

### Scene 004

| Object | Approved start | Gated |
| --- | ---: | --- |
| `01-head` | 395 | Yes |
| `02-arm-mug` | 408 | Yes |
| `03-torso` | 410 | Yes |
| `04-legs` | 432 | Yes |
| `10-chair-desk-laptop` | 457 | Yes |
| `31-window-plant-stack` | 524 | Yes |
| `30-calendar-plant-files` | 589 | Yes |
| `20-whiteboard` | 673 | Yes |

### Scene 005

| Object | Approved start | Gated |
| --- | ---: | --- |
| `01-head` | 720 | Yes |
| `02-arms-mug` | 720 | Yes |
| `10-chair` | 722 | Yes |
| `03-torso` | 723 | Yes |
| `11-laptop` | 726 | Yes |
| `12-desk` | 730 | Yes |
| `13-desk-cards` | 732 | Yes |
| `20-window-stacks` | 766 | Yes |
| `30-calendar-plant-files` | 808 | Yes |
| `40-whiteboard` | 854 | Yes |

## Command

```text
node scripts/motion-report.mjs <export.mp4> --scenes <starts.json> --out <folder> --project <project-folder>
```
