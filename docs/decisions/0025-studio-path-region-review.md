# 0025. Review path regions in the local studio and persist progress beside the proposal

Status: accepted

Date: 2026-11-11

PRD sections affected: AS-05, AS-11; refines decisions 0006 §5, 0007 §6 and §9, 0013

## Context

Decision 0006 keeps approval out of `proposal.json`, and decision 0007 keeps corrections and the approved plan in the session only. Card C027 needs a production reviewer to open a proposal in the local studio page, resolve each region while looking at the artwork, and leave with an approved plan on disk that survives stopping the server. Decision 0013's page only lists, previews and exports projects.

## Decision

1. **Proposals folder.** The studio resolves a configurable proposals root the same way as the projects root (`STUDIO_PROPOSALS_DIR`, default `<repo>/proposals`). Folder ids follow the same rules as project ids. Listing shows direct children that open as proposals; a failed open of one folder does not hide the others.
2. **Open and refuse.** Opening runs `ProposalSession.open`. A folder that is not a valid proposal, whose source image no longer matches its recorded SHA-256, or whose `proposal.json` claims `approved: true` is refused with the existing codes. A refused open leaves the previously open proposal, its progress and its approved plan untouched.
3. **Review progress on disk.** Resolved region notes and path corrections (draw order and path points) are written beside the proposal as `review-progress.json` after every successful resolve, reverse, move or replace. Reopening the same folder restores that progress. The proposal file is never rewritten and never says approved.
4. **Reverse reopens.** Reversing a path that a review region touches clears that region's resolved note, the same way a replacement does. Reordering or moving a path still does not reopen a region (decision 0007 §6, except for reverse). The reviewer must resolve the region again after a direction change.
5. **Approve writes a plan file.** `approve()` still refuses while any region is unresolved (`approve.unresolved-review`). On success it writes `approved-plan.json` beside the proposal with the source SHA-256, corrected paths, draw order, reviewed region notes and revision. The in-session approved plan and the file agree. `proposal.json` stays `approved: false`.
6. **Studio page.** The page lists proposals, opens one, shows the selected region's artwork with the flagged strokes numbered in draw order and their direction marked, records accept / reverse / move-earlier / move-later, resolves with an optional note, and approves when every region is resolved. Keyboard and live-region behaviour match the existing preview and export sections. Artwork files are read, never modified.
7. **Out of this record.** Bulk resolve, hand-drawn replacement in the page, running `propose-paths` from the page, combining plans into a scene (C028), multi-user review, and new browser or accessibility tooling stay out of scope.

## Consequences

- A review sitting can stop and resume without losing notes or corrections.
- C028 can read `approved-plan.json` without opening a live session.
- Decision 0007 §6's "reordering and reversing do not reopen" is narrowed: reverse reopens; reorder and move do not.
- Decision 0007 §9's "writing … to disk belongs to later cards" is fulfilled here for proposals; the project document still does not store these files.
- No new dependency; `docs/licenses.md` is unchanged. Production artwork and review output stay outside the repository.
