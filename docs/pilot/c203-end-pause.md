# C203 end-pause check

Run `node scripts/check-editor-tasks.mjs` with Chrome installed. The check uses a disposable synthetic project, a fresh browser profile and an isolated loopback port.

## Local evidence

- At 1440 × 900 in Whole video zoom, the zero-length end-pause block and its resize edge were fully visible. Selecting the block focused the last scene's labeled Pause at the end field.
- Selection left all project files and the Undo depth unchanged. The resize button accepted keyboard focus and exposed its label to assistive technology.
- Entering 1 s, dragging the edge and pressing Shift+Right each saved 600 additional ticks. All three paths produced byte-identical project documents. Each added one Undo step, and Undo restored the original project bytes and history depth.
- All seven editor tasks passed without diagnostic clicks. The 61 source fixture files remained unchanged and no external requests were made.

The focused tests cover the zero-length block, canceled drags, keyboard resizing and preservation of the authored drawing window when editing the last pause. The walkthrough uses synthetic artwork and narration.

The walkthrough also holds the restored preview response while dragging after Undo. This verifies that the picture can finish preparing while the restored controls accept another edit. A focused test covers a pointer release whose final move was coalesced by the browser.
