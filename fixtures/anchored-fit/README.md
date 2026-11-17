# Anchored-fit baseline (C058)

`no-anchor-timing.json` is the timing the paced and compressed fits produced for scenes with no word anchors, before card C058 changed the anchored fit. It was generated from `origin/main` at commit `79d65be` with `src/project/testing/no-anchor-snapshot.js`, not from the C058 code.

`src/project/same-word-fit.test.js` regenerates the same cases and requires the result to match this file. A scene with no anchors must keep its starts, durations, reveal settings, and stroke ticks. Change this file only when an approved decision changes unanchored timing, and say so in that decision.

# Free-pen baseline (C059)

`free-pen-timing.json` is the timing the paced fit produced on `origin/main` at commit `fa2886b` (C058 merged, before the wait-for-the-pen rule) for seven cases where no drawn object has to wait: a scene with no anchors, words with no anchors, anchors whose words arrive long after the pen finished, a run that slows to end exactly on the next word, a same-word run followed by a far anchor, an anchored wipe that runs while the pen draws, and the prepared-scene fixture with two far-apart anchors. It was generated with `src/project/testing/free-pen-snapshot.js` before `src/project/cues.js` was changed, not from the C059 code.

`src/project/pen-wait-fit.test.js` regenerates the same cases and requires the result to match this file byte for byte. Change this file only when an approved decision changes timing for a scene whose pen is free at every anchored word, and say so in that decision.

# Spare-time baseline (C060)

`spare-time-timing.json` is the timing the paced fit produced on `origin/main` at commit `fd59641` (C059 and decision 0042 merged, before the spare-time change of decision 0043) for four cases built from `src/project/testing/fill-sweep-scenes.js`, a scene with one ink object and a second object that has an ink stroke and 24 fill sweeps: two anchored fits whose 30% band is above the pen minimum (a 40-tick and a 20-tick lift between the two runs, so there is real spare time and the fill sweeps take pen time), and the same scene with no anchors, once with the band above the pen minimum and once below it. It was generated with `src/project/testing/spare-time-snapshot.js` while `src/project/cues.js` was still identical to `origin/main`, not from the C060 code.

`src/project/spare-time-fit.test.js` regenerates the same cases and requires the result to match this file byte for byte. Change this file only when an approved decision changes timing for such a scene, and say so in that decision. The cases that decision 0043 changes (a pen minimum at or above the band) are checked by property in the same test file, not pinned here.
