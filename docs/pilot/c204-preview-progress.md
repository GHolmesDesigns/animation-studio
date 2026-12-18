# C204 preview progress check

Run `node scripts/check-editor-tasks.mjs` with Chrome installed. The walkthrough uses a disposable synthetic project, a fresh Chrome profile, an isolated loopback port and a temporary projects directory. The script checks control visibility against the viewport and clipping ancestors without scrolling.

## Local evidence

- Headless Chrome at 1440 × 900 completed all seven C193 tasks with zero diagnostic clicks and no known or unexpected visibility failures.
- The source fixture's 61 file hashes remained unchanged. No external requests were made.
- A controlled preview-status response displayed `Preview ready to 0:12 of 0:48.` The status was fully visible and exposed `role="status"` for assistive technology.
- The walkthrough observed no raw frame or tick count pairs in Animate. The project file hashes stayed unchanged while reading progress.
- The focused formatter test reproduced the old raw-count label before the change. Focused tests also cover completed and invalid counts and distinguish clock times from raw counts.

The controlled response verifies display behavior independently of preview preparation speed. No performance measurement was made.
