# C199 preview picture reuse

Run `node --test src/studio/preview-reuse.test.js` for the synthetic six-scene
fixture. After changing a layer in scene 2 and starting preparation at the last
frame, the previous scheduler stopped at the end with 425 of 510 frames ready.
The revised scheduler completes all 510. The counting renderer confirms that
each changed frame is rendered once and scenes 1 and 3–6 are never rendered
again. A held, canceled render cannot store stale pixels after an edit.

The pixel check compares retained PNG bytes with fresh renders for the five
unchanged scenes. The changed scene returns no cached picture. Project-file
hashes remain unchanged and the cache directory is outside the saved project.

Run `node scripts/check-editor-tasks.mjs` for the isolated synthetic Chrome
walkthrough. At 1440 × 900, all seven tasks passed with no visibility failures.
The completed-boundary picture matched, the source fixture's 61 file hashes
were unchanged, and the browser made no external requests.
