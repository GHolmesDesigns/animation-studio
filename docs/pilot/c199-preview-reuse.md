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
visibility, the layer metadata and the SHA-256 of each source file. Incomplete
or unknown layers retain the full scene identity. Endpoint fingerprints are reused while their source hashes agree. Each access
checks file identity, size and timestamps before reusing a source hash. Changed
files are hashed again. Preparation jobs include source hashes, and a render is
checked again before its picture is stored.

A disposable six-scene benchmark used six separate 1920 × 1080 noisy PNGs of
8,298,078 bytes each. One run measured synchronous preparation at 35.23 ms
cold, 0.12 ms warm, and 0.28 ms after a scene edit. The baseline measured
0.51 ms, 0.12 ms, and 0.11 ms respectively. These figures cover preparation
scheduling and hashing, with no frame rendering. The operating system file
cache was warm after fixture creation.

A second synthetic run with six separate 8,298,078-byte HD PNGs measured
35.03 ms cold preparation, 1.60 ms warm, and 0.83 ms after a scene edit.
The prior implementation measured 34.61 ms, 0.13 ms, and 0.23 ms. One thousand
cached reads took 95.40 ms with revalidation and 45.14 ms previously. These are
single-run local timings with warm OS file cache. Unchanged files are not read
in full on each access.
