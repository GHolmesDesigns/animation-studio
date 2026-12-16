# 0106. C191: prepare preview frames in a bounded temporary cache

Status: accepted

Date: 2026-12-15

PRD sections affected: 10.6, AN-14

## Context

The studio's existing preview renderer can take longer than one frame interval
to draw a 1080p project frame. C191 calls for preparing preview pictures ahead
of playback while preserving the shared preview and export renderer.

## Decision

Prepare preview PNGs sequentially on an interruptible worker thread through the
existing studio preview encoder and store them in a size-limited temporary
directory outside project data and history. Cache entries are scoped to the
scene contents and current hand. A changed scene therefore invalidates its own
pictures while other scenes remain available. Save, scrub, and export requests
pause background preparation; closing or switching projects stops its active
job. Closing the studio server removes the temporary directory.

During playback, serve a ready picture immediately and skip an unprepared
picture so the audio clock keeps moving. Continue to use the existing
playback transport and scene engine.

## Consequences

Preparation uses the server's available CPU and stops at request boundaries.
The bounded cache may evict earlier pictures from long projects; a later
request can prepare those pictures again. Pictures are temporary and never
become part of a saved project or edit history.

## Verification

Focused tests compare cached PNG bytes with direct preview bytes by SHA-256,
change a layer cue and confirm the other scene is not rendered again, enforce
the byte cap, verify close cleanup, and confirm playback skips an unavailable
picture. `npm run qa` passed all 921 tests. The isolated Chrome playback check
reported 9.93 seconds of playhead movement in 10.00 seconds, zero backward
audio moves, one audio start, and at most one open picture request.

`node scripts/check-preview-preparation.mjs` exercised an animated 57-second
1920×1080 fixture: all 1,711 frames prepared in 375.82 s; 300 distinct prepared
PNGs were returned in 10.01 s (29.98 pictures/s). A follow-up save-only run on
the same fixture measured 175.25 ms without preparation and 152.04 ms during
preparation (−23.21 ms added latency).
