# C199 preview picture reuse

Run `node --test src/studio/preview-reuse.test.js` for the synthetic six-scene
fixture. After changing a layer in scene 2 and starting preparation at the last
frame, the previous scheduler stopped at the end with 425 of 510 frames ready.
The revised scheduler completes all 510. The counting renderer confirms that
each changed frame is rendered once and scenes 1 and 3–6 are never rendered
again. A held, canceled render cannot store stale pixels after an edit.

A cue-only edit also retains the next scene’s 15 incoming-wipe frames when
its outgoing completed picture is unchanged. Changing visible outgoing art
invalidates those 15 frames, while a cut and post-wipe frames stay ready.
The pixel checks compare retained PNG bytes with fresh renders for the five
unchanged scenes. The changed scene returns no cached picture. Project-file
hashes remain unchanged and the cache directory is outside the saved project.

Run `node scripts/check-editor-tasks.mjs` for the isolated synthetic Chrome
walkthrough. At 1440 × 900, all seven tasks passed with no visibility failures.
The completed-boundary picture matched, the source fixture's 61 file hashes
were unchanged, and the browser made no external requests.

The outgoing fingerprint uses the shared renderer’s completed-layer order and
visibility, layer metadata and the SHA-256 of each source file. Incomplete or
unknown layers retain the full scene identity. Endpoint fingerprints are reused
while their source hashes agree.

Source hashes come from the bytes read on access. A scan hashes each distinct
layer path once and shares the result within that scan. A render carries the
captured layer bytes to the renderer, and the source identity is checked again
before storing the picture. Cache reads validate the requested picture against
current source bytes.

Each preview request captures the resolved hand and its content identity once.
The captured hand is used for both the request’s cache identity and its render.
Background renders capture and recheck their own inputs. A playback miss avoids
another project scan only while the same project object, generation and hand
identity have an active preparation job. Saved replacements and changed hands
receive the normal preparation checks. Out-of-band source changes are still checked on reads and
render snapshots.
