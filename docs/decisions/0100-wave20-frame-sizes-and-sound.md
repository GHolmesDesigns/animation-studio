# 0100. Wave 20: five frame sizes, one per project, and one music track

Status: accepted (the owner filed Wave 20 as milestone 20 on 2026-12-14)

Date: 2026-12-14

PRD sections affected: 4.A (Formats), 5.6 (AU-05), 5.7 (MA-01), 6.2 (FR-CE-1), 12.2

Cites [0015](0015-studio-preview-resolution.md), [0030](0030-automated-motion-gates.md) and [0099](0099-c164-flagship-cut-accepted.md). It does not edit any of them, and it does not edit the PRD.

## Context

Every studio project and every export has been 1920×1080. The PRD lists five formats, chosen when a project is created, and one format per project. The production in 0099 is finished, and the next videos need other shapes and sound under the narration.

## Decision

1. **Five frame sizes, chosen at creation.** Presentation (16:9) 1920×1080, Instagram Story (9:16) 1080×1920, Instagram Post (4:5) 1080×1350, Instagram Feed (5:4) 1350×1080 and Square (1:1) 1080×1080. 16:9 is the default. No other size is accepted.
2. **One size per project.** It is saved in the project document (schema 9) and does not change afterwards. Older projects migrate forward to 1920×1080. Copying a video to another size is not part of this wave.
3. **Artwork is drawn at the project's size.** PSD import takes a canvas that matches and refuses any other. Nothing is scaled, cropped or letterboxed.
4. **The motion report grades 16:9 and 5:4 only.** Both are 1080 pixels tall, so the measures against height carry over. For 9:16, 4:5 and 1:1 the report says the size is not graded and gives no Pass.
5. **One music track.** A project carries one music track under the narration.
6. **The rest of the wave.** An MP3 voiceover (C171), lettered layers drawn in letter order (C173), and a 5:4 Brightwell video made in the studio and graded (C174).

## Consequences

- Export stays at 1920×1080 until C169. Until then the studio refuses to start an export for any other size, so nothing is cropped or letterboxed into a 16:9 file. C169 removes that refusal.
- A preview frame is now limited by the window's height as well as its width, so a tall frame is shown whole. The preview bitmap keeps the budget in 0015.
- The hand art in production reaches far enough for 16:9, 5:4 and 1:1. 9:16 and 4:5 need longer art from the owner before they can export with a hand (C169).
- A project saved at schema 9 cannot be opened by an earlier version of the studio.
