# Anchored-fit baseline (C058)

`no-anchor-timing.json` is the timing the paced and compressed fits produced for scenes with no word anchors, before card C058 changed the anchored fit. It was generated from `origin/main` at commit `79d65be` with `src/project/testing/no-anchor-snapshot.js`, not from the C058 code.

`src/project/same-word-fit.test.js` regenerates the same cases and requires the result to match this file. A scene with no anchors must keep its starts, durations, reveal settings, and stroke ticks. Change this file only when an approved decision changes unanchored timing, and say so in that decision.
