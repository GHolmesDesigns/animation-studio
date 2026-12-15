# 0105. C180: clock preview playback independently of pictures

Status: accepted

Date: 2026-12-15

PRD sections affected: 10.6, AN-14

## Context

The studio waited for each preview response before advancing the playhead. Slow
renders delayed the transport and caused repeated seeks in the audio.

## Decision

Use narration time while narration plays, otherwise music time when starting
without narration, and elapsed time when sound is unavailable or has ended.
Start each available track once per play action. Explicit seeks and restarts
may reposition audio. A looping music clock accounts for its wraps.

Keep one picture request open at a time. While it runs, retain the latest
desired frame and request that frame next. A pause, step, or seek invalidates
older responses and requests the exact selected frame. The existing server
renderer and export path remain unchanged.

## Verification

The isolated Chrome check in `scripts/check-preview-playback.mjs` uses a
57-second 1920×1080 blank project and a generated silent narration WAV. On this
machine the original transport advanced 2.00 seconds in 10.01 seconds with
three backward audio moves. The updated transport advanced 9.93 seconds in
10.00 seconds with zero backward moves and one audio play call. The real
Flagship project and audible listening quality were not checked by this fixture.
