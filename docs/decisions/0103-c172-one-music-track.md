# 0103. C172: one music track under narration

Status: accepted (Wave 20, milestone 20, 2026-12-14)

Date: 2026-12-14

PRD sections affected: 5.6 (AU-05, AU-07), 6.6 (FR-AU-1, FR-AU-4), 12.2

Cites [0100](0100-wave20-frame-sizes-and-sound.md). This decision refines its one-track soundtrack scope and does not edit the PRD.

## Context

Wave 20 adds one project soundtrack below the narration. The pilot has one narration clip, a shared preview/export mix plan, and a versioned editable project document.

## Decision

1. A project may store one user-supplied MP3 or WAV soundtrack, up to 64 MiB. MP3 is converted to PCM WAV for storage. The repository ships no music.
2. Music starts at project frame 0, loops when shorter than the video, and stops at the video's end when longer.
3. Music fades linearly to silence over the final 1.5 seconds of the video. There is no fade-in or automatic ducking.
4. The level range is −40 to 0 dB, default −18 dB. Voice level is unchanged.
5. Preview and export consume the same mix plan. The frozen snapshot pins the music bytes and hash.
6. Project schema 10 adds an optional music reference; older projects migrate with no music. Snapshot schema 4 records the frozen track and its hash.

## Consequences

- Track addition, replacement, removal, and level changes are saved as single undoable edits.
- Earlier Studio versions cannot open a project after it has been saved as schema 10.
- No music asset or licensing claim is included with the application; users supply tracks they may use.
