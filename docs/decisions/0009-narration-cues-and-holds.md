# 0009. Author scene and object cues against one project narration track

Status: accepted

Date: 2026-11-10

PRD sections affected: AU-01, AN-04, TL-01, FR-AU-1 (trim/fade out of scope), W7 failure path (narration longer than picture), 10.5 ticks

## Context

Card C007 asks an animator to import the pilot voiceover, place scene holds and object draw cues against what they hear, and keep those values across reopen. Decision 0005 derives stroke timing inside a scene with no audio clock. Decision 0008 stores that derived timing per scene but has no narration reference, no project-absolute cue, and no hold after the last stroke. The real pilot WAV lives outside the repository and must not be committed; tests use synthetic PCM.

## Decision

1. **One project-level narration track.** Schema 2 adds `narration`: `null` or a PCM WAV reference under `narration/` (`file`, `sha256`, `sampleRate`, `channels`, `bitsPerSample`, `durationTicks`, `durationSamples`). Only uncompressed PCM (format tag 1), 16-bit, 1 or 2 channels is accepted. Truncated, float, ADPCM and container-mismatched files are refused with a stable error and do not replace the open project. The source samples are never rewritten when a cue moves.
2. **Authored cues and holds are integer ticks.** Each scene stores `cueTicks` (project-absolute start), `holdTicks` (extra time after the last stroke, a non-negative multiple of one frame), and `objectCues: [{ layerId, cueTicks }]` where object `cueTicks` is scene-relative and a non-negative multiple of one frame. An object is a layer (decision 0007). Absolute frames are derived: scene frame = `cueTicks / 20`, object frame = `(scene.cueTicks + object.cueTicks) / 20`.
3. **Stroke ticks stay derived from cues.** Editing a cue or hold re-runs `resolveTimeline`, shifts each object's strokes so its first stroke starts at its object cue, then sets `timing.durationTicks = lastStrokeEnd + holdTicks`. Saved stroke ticks remain what reopen plays (decision 0008); cues are the values the animator edits. A scene revision keeps its cues and re-applies them after the new stroke plan.
4. **Narration overrun is a report, not a corrupt open.** Video duration is `max(scene.cueTicks + scene.timing.durationTicks)`. When narration is longer, the studio reports both durations in ticks and frames (`narration.overrun`) and still keeps the imported track and cues.
5. **`mixPlan`.** The engine exports `mixPlan(project)` as one voice clip from tick 0 for the narration duration, gain 1, no fade, no music. That satisfies the AGENTS.md engine contract for this card without a multi-track mixer.
6. **Synced playhead.** Project preview seeks by authored frame and reports the matching PCM sample index (`floor(projectTicks * sampleRate / 600)`). There is still no windowed audio device in the repository; tests assert frame and sample together.
7. **Schema migration.** `PROJECT_SCHEMA_VERSION` becomes 2. Schema 1 documents migrate by setting `narration: null`, `cueTicks: 0`, `holdTicks: 0`, and empty `objectCues` (filled from authored stroke starts on load). The archived v1 fixture stays byte-stable and must still open.

## Consequences

- Reopen preserves narration reference, scene cues, object cues and holds.
- Fit-to-narration, waveform UI, TTS, word sync, music and multi-track mixing stay out of scope.
- No new dependency; the WAV header is parsed in-process like PNG headers.
- Changing these fields later is a schema bump with a new archived fixture.
