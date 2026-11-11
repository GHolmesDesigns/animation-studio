# 0011. Export a narrated 1080p MP4 from a frozen snapshot with FFmpeg

Status: accepted

Date: 2026-11-10

PRD sections affected: RN-02, RN-03, RN-07, AN-14, AU-01, 10.6, FR-RN-1, W10, preview/export parity acceptance

## Context

Card C009 asks the studio to export one playable 1920×1080, 30 fps H.264 MP4 with the approved drawing motion and recorded voiceover, using only a validated freeze from C008. Preview already shares `resolveTimeline` / `renderFrame` / `mixPlan` (decisions 0005 and 0009). The repository has no encoder yet. The PRD recommends FFmpeg for encoding and muxing. AGENTS.md forbids GPL in deployed services unless a decision record approves the deployment model.

## Decision

1. **Export only from a loaded render snapshot.** `exportNarratedMp4` never reads `project.json`. Working-project edits after freeze cannot change the cut. The session may resolve `renders/<id>/` beside the open project and then call the same function.
2. **One frame source.** Every exported frame is `renderFrame` of the active scene's authored timeline at the matching local frame, then scaled to the snapshot's export size. There is no second renderer.
3. **Pilot scale.** Scene canvases that divide the export size evenly (the 320×180 fixture into 1920×1080) use nearest-neighbour upscaling so raw export pixels are a deterministic integer scale of the preview bitmap. Other sizes letterbox onto a white 1080p frame with integer nearest-neighbour fit; no fractional resampling.
4. **Duration.** Output length in frames is `max(videoDurationFrames, narrationDurationFrames)`. After the composed video ends, the last drawn frame is held so narration is not cut off. Frame indexes are the half-open project range `[0, frameCount)`.
5. **Encoder.** Local and CI export shell out to an `ffmpeg` / `ffprobe` on `PATH` (or `FFMPEG_PATH` / `FFPROBE_PATH`). Video is H.264 (`libx264`, yuv420p, no B-frames, fixed GOP), audio is AAC from the frozen narration WAV via `mixPlan`'s single voice clip starting at tick 0. The pilot accepts a system FFmpeg binary, including GPL-enabled builds used only on developer machines and CI agents; a future cloud worker image must pin a documented LGPL-compatible FFmpeg build (or replace this adapter) before production deploy.
6. **Raw vs decoded checks.** Raw RGBA frames (after scale, before encode) are hashed with SHA-256 under a fixed Node environment for exact regressions. Decoded MP4 samples may differ because H.264 is lossy; the agreed visual tolerance is mean absolute per-channel error ≤ 8 and max per-channel delta ≤ 48 against the raw frame at the same index.
7. **Atomic publish.** Encoding writes a staging file beside the destination. The destination path is created only after encode and ffprobe validation succeed. A failure deletes the staging file and leaves no destination presented as a finished video.

## Consequences

- C009 can prove preview/export cue parity and re-export stability from a frozen cut without cloud queues.
- CI and local `npm run qa` require FFmpeg on `PATH`.
- Adding codecs, chunking, or cloud workers needs a new decision; this card stays single-process 1080p30.
- `docs/licenses.md` records the FFmpeg runtime requirement; no npm encoder package is introduced.

## Addendum (C012): stream frames to FFmpeg instead of staging a raw file

Date: 2026-11-10

Item 5 described FFmpeg reading a raw RGBA input file. That staging file was built from one in-memory buffer holding every frame, and Node caps a buffer at 2 GiB, so any cut longer than 258 frames at 1920×1080 failed (about 8.6 seconds). The pilot excerpt is 986 frames, and a raw file for it would be about 8.2 GB.

Decision: the exporter composes each frame with `composeExportFrame` on demand and pipes it to `ffmpeg -f rawvideo -i pipe:0` with backpressure. Memory stays at about one frame whatever the length of the cut, and no raw file is written. Nothing else in this record changes: the frame source, scaling, encoder settings, visual tolerance, hash checks, and atomic publish are as decided above. A 986-frame cut encodes in about 15 seconds on the development machine.

Measured on 2026-11-10 with the two-scene fixture cut: 696 frames peaked at about 137 MiB and 986 frames at about 147 MiB. The old code failed the 986-frame cut after allocating about 7.9 GiB.

## Addendum (C013): stall timeout and kill-before-cleanup

Date: 2026-11-10

C012 started the 300 s limit when ffmpeg was spawned, so frame composition counted against it. At about 14 ms per frame, a cut of roughly 21,000 frames (about 12 minutes) would fail with `encoder.timeout` even while ffmpeg kept accepting frames.

Decision: the 300 s value is a **stall limit**, not a wall-clock budget for the whole cut. `runBinaryWithFrames` resets the timer each time a frame is accepted into the encoder's stdin (including after a backpressure drain). Compose time between accepts does not accumulate. An encoder that stops reading still fails with `encoder.timeout` within one stall window. Scaling the limit by `frameCount` was rejected because a stuck encoder on a short cut would then wait proportionally longer.

On timeout or a frame-compose error, the runner kills the child and resolves only after the process has closed. That ordering lets the exporter's `finally` delete the staging folder without Windows `EBUSY` / `EPERM` races on `export.partial.mp4`. Failure codes stay `encoder.timeout` and `export.failed`.

## Addendum (C015): one runner; exit 0 before all frames is failure

Date: 2026-11-10

`runBinary` and `runBinaryWithFrames` share one spawn, timeout, kill-then-resolve, and error-shaping path. Buffered probes still use a wall-clock timeout and return stdout; frame-fed encodes still use the stall timer from C013.

If the child exits with code 0 before the frame iterator is exhausted, the result is `{ ok: false }` with `encoder.failed` and a message that includes how many frames were delivered. A successful exit 0 requires every frame to have been written (or the iterator to have been empty). The finished MP4's SHA-256 is hashed from a read stream so peak memory does not grow with file size.
