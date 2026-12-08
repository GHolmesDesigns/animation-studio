# 0088. Zero-length words share the span of the next word with a length

Status: accepted

Date: 2026-12-08

PRD sections affected: §11.1, §11.3, TL-04, FR-AU-2

Refines decision 0039, point 3. Decision 0038's words file format is unchanged.

## Context

C145's joined Flagship narration was saved without words: transcription returned `transcription.malformed` at word 27. A local run on 2026-12-08 on the same WAV (SHA-256 `cc2748b2855e9c2ce56dce7b5945cba9392d65eca9db6f5d644480700c95a430`) returned 120 words. Five had `start` equal to `end` after a long silence: "Send", "me" and "your" at 12.84 s, "Every" at 43.16 s, and "Order" at 51.52 s. `parseWhisperFilterOutput` refused the whole transcript at the first of them, so C146 used a hand-made file of 32 words.

## Decision

1. A word whose `start` equals its `end` is zero-length. A run of zero-length words, together with the next word that has a length, shares one span. The span starts at the first zero-length word's start and ends at the end of that next word. It is split evenly, in order. The first word of the run keeps its start time and the last word keeps the end of the next word.
2. Still refused as `transcription.malformed`: a word that ends before it starts, a negative time, overlapping words, a zero-length word with no word after it that has a length, and a span too short to give every word in the group one tick (1/600 s).
3. Words that already have a length are not changed, so a transcript with no zero-length word produces a byte-identical words file.
4. The change is in `parseWhisperFilterOutput`, so the studio, `transcribe-narration.mjs` and `produce` all get it. No other word's time is corrected.

## Consequences

- A narration with pauses between scenes gets every word when added in the studio. On the Flagship WAV the local run saved 120 words, with "Send", "Every" and "Order" at 12.84, 43.16 and 51.52 s.
- Times inside a shared span are an even split, not a measured value. The tick check in point 2 only guarantees each word is at least one tick long.
- A different model, a cloud service, forced alignment, and editing word times stay out of scope, as in decision 0039.
