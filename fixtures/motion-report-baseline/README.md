# Motion-report baseline (C061)

`input/` is a frozen copy of `fixtures/motion-report/` (the 90-frame fixture cut, its scene, still and scene starts). No test rebuilds it, so its bytes stay fixed and the report's `video.sha256` stays stable.

`expected/` holds the `motion-report.json` and `motion-report.md` that `origin/main` at commit `87938a2` (before C061) wrote for that cut in three cases where no scene has a word-anchored object:

| Folder | Project passed with `--project` |
| --- | --- |
| `words-no-anchors` | Narration with three timed words, no object tied to any of them |
| `no-narration-words` | No narration, so no object can be anchored |
| `no-project` | None (no object rows) |

`src/motion-report/unchanged-report.test.js` rebuilds each case with the current code and compares the bytes. Build the projects with `src/motion-report/testing/fixture-project.js`. To regenerate after a deliberate change to an unanchored report, run the same cases on the commit that should be the new reference.
