# 0039. Transcribe narration on this machine with whisper.cpp

Status: accepted

Date: 2026-11-14

PRD sections affected: §11.1, §11.3, TL-04, FR-AU-2

Refines the provider list in §11.1. Decision 0038 stores word timings; this record covers how a timings file is produced. Forced alignment, cloud speech, and a studio control stay out of scope.

## Context

The pilot narration has a music bed, so pause detection cannot find words. §11.1 lists `STT.align({ audio, text })` for forced alignment against a supplied script. This card needs a transcript from audio alone: `STT.transcribe({ audio }) → words`. The system FFmpeg on the development machine already includes a `whisper` filter backed by whisper.cpp. The model file is large and must stay outside the repository.

Before writing the adapter, the filter was run on the pilot narration with `format=json` and `max_len=1`. It writes one JSON object per line, `{ "start", "end", "text" }`, with start and end in milliseconds, and one segment per word (for example `{"start":14600,"end":14810,"text":"built"}`). With `queue` longer than the file, ffmpeg logs a single pass over every sample. Two passes with `use_gpu=false` produced byte-identical transcripts.

## Decision

1. **Interface.** The first speech-to-text adapter is `STT.transcribe({ audio }) → words`. `audio` is a local WAV path. Words are `{ text, startSeconds, endSeconds }`. This is not `STT.align`; no script is supplied.
2. **Adapter.** One adapter shells out to `ffmpeg` on `PATH` (or `FFMPEG_PATH`) and runs the `whisper` filter: `language=en`, `format=json`, `max_len=1`, `use_gpu=0`, and `queue` a few seconds longer than the file so the whole narration is one pass. The model path is `WHISPER_MODEL`. No npm package is added.
3. **Timings file.** The command writes decision 0038's file: narration SHA-256, engine `whisper.cpp`, model file name, and word times in seconds. Milliseconds from the filter are divided by 1000. A result that is unordered, overlapping, outside the narration, or not valid filter output is refused and no file is written.
4. **Cost.** Every completed filter call records `provider` `whisper.cpp`, `model` (the file name), `units` (audio seconds from the WAV sample count), `unitCost` 0, and `total` 0. There is no workspace or job on this local command.
5. **Tests.** Automated tests parse a recorded filter transcript and refuse a missing model, an unreadable model, and an unsupported WAV. They do not load a model and do not open a network connection.

## Consequences

- A developer with FFmpeg's whisper filter and a local model file can produce a timings file for C051. CI does not need the filter or the model.
- The checked model file is `ggml-base.en.bin` from the whisper.cpp Hugging Face repository. Its SHA-256 on this machine is `a03779c86df3323075f5e796cb2ce5029f00ec8869eee3fdfb897afe36c6d002`.
- Replacing the engine, adding forced alignment, or calling a cloud speech provider needs a new decision.

## Addendum (C052): the frame check is dropped for this WAV

Date: 2026-11-15

The owner kept the transcript of `Narration handoff - 003.wav` and dropped the requirement that pilot frame 396 fall within "built" and frame 690 within "them". On this file those frames sit in the music bed. "built" is at 14.600–14.810 s and "them" in "both of them" is at 22.120–22.290 s. The three approved cue phrases are in the transcript. The WAV matches the source video from time 0; those frame numbers were measured from the excerpt in-point. TL-04's 100 ms object-start gate is unchanged for later cards that bind objects to words.
