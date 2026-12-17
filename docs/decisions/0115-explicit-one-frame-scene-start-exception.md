# 0115. Allow an explicit one-frame scene-start exception

Status: accepted

Date: 2026-12-17

PRD sections affected: AN-04, TL-04, FR-AU-3

## Context

Decision 0112 keeps the usual lead when it follows previous speech and
otherwise uses the first frame after that speech. A drawing can miss its
available window by less than a frame. The normal match must remain unchanged
when it already succeeds.

## Decision

After the normal match refuses a drawing for a shortfall of 1–19 ticks, trial
the next scene's start exactly one frame (20 ticks) later. This is an exception
to 0112's choice of lead or first frame. Keep the opening word, all word times,
the incoming transition and all other scene starts unchanged. The new start
must follow previous speech, satisfy the opening-frame rule and leave enough
time for the wipe and pen lift. The actual first stroke must remain within
100 ms of its word. Decision 0114 still governs an explicitly chosen cut.

Validate the entire match in memory before showing an offer. Enforce scene
order, drawing speed and share, pen travel, the applicable 15-frame transition reserve and
all applicable holds, including the two-second hold for an in-scene wipe.
Recheck the following scene's drawing window and every other scene. Reject the
candidate if any limit fails or another scene start would have to move.

Try the later start first. If it cannot fit, trial shortening the refused
scene's editable end pause by one frame only when that pause provides at least
20 ticks of usable surplus above every required hold. The match must actually
use that pause in its budget. A saved pause that the matcher ignores cannot
make a valid offer. Never shorten a required hold or transition reserve.

Show the scene and layer name, the exact proposed change and distinct timing
values before acceptance. Apply only on the user's click, through the normal
edit path with the fully validated match as one Undo step. Revalidate against
the current project before saving. A stale or failed trial leaves the project
and history unchanged. A successful normal match, an exact fit, and a
shortfall of 20 ticks or more receive no exception or offer.

## Consequences

A synthetic full-match trial with an in-scene wipe needed 750 ticks and had
749. Moving only the next cue by 20 ticks allowed the drawing to finish with
the fixed holds intact. The next stroke began 20 ticks after its word. A
749/749 trial already passed, and a 769/749 trial was outside the offer range.
The cue override in the trial was explicit. Editing a saved cue or pause alone
did not change the normal proposal.

Existing successful projects retain their timing. A refused match can still
have no valid alternative. The implementation card must verify both the
candidate and the saved Undo behavior before presenting the offer.
