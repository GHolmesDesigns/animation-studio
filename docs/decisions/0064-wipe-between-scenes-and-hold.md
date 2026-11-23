# 0064. Wipe between scenes and hold the finished picture

Status: accepted

Date: 2026-11-23

PRD sections affected: AN-04, FR-AU-3; cites decisions [0047](0047-propose-scene-cues-and-object-words-from-the-narration.md) and [0058](0058-propose-fewest-density-wipes.md). It does not rewrite 0058. Decision 0058 remains the record of the fewest in-scene wipes. This record is the later rule that those wipes are not used to keep the pen moving while art is already visible.

## Context

Decision 0058 proposes in-scene left-to-right wipes when a paced fit refuses a scene as `duration.too-dense`, so the pen can finish inside the narration window. That reveals artwork while the hand is still drawing other layers in the same scene. The picture Bulb & Board asked for is the opposite: inside a scene the hand draws the art, the finished scene holds with the pen off, and the change to the next scene is a wipe.

Scene length stays the narration window (decision 0047). The video stays the narration's length.

## Decision

1. **Drawn layers stay on the pen.** A layer the plan leaves on the pen is revealed by the hand along its path. Produce does not add an in-scene wipe, fade or pop to it. A reveal the plan already sets is unchanged (decision 0060).
2. **A layer the pen cannot draw rides the scene wipe.** When path proposal refuses a layer as `input.no-line-art`, `input.not-line-art` or `input.too-complex`, and the plan did not set wipe, fade or pop, produce does not stop and does not give that layer its own wipe. The layer stays in the scene with no strokes, so it is visible from the first frame. The scene-change wipe carries it in. The paths step lists it as `sceneWipeLayers`.
3. **The scene change is one wipe.** At the next scene's cue, the finished picture wipes left to right into the next scene for `DEFAULT_REVEAL_DURATION_FRAMES` (15 frames). The pen is off during that wipe. Preview and export both take the frames from `renderFrame`; the wipe blends those two frames with the same front as an object wipe.
4. **The hold is the time left in the scene.** After the pen's last stroke the finished picture holds with the pen off until the wipe. That hold is at least the wipe's duration. The incoming scene's pen does not enter until the wipe has finished.
5. **A hold that will not fit stops the run.** If the pen cannot finish and still leave that hold, or cannot stay off during the incoming wipe and still finish, produce stops. The message names the scene. No layer inside the scene is wiped to buy the time, and nothing is exported.
6. **Unchanged.** Decision 0058's text and its search stay as the record of the fewest in-scene wipes. Produce does not run that search. Decision 0047's cue placement, the narration window, and the video's length are unchanged.

## Consequences

- A two-scene cut shows each drawn layer under the hand, then one 15-frame wipe with the pen off, after a hold of at least 15 frames.
- A scene that cannot leave that hold stops by name instead of revealing art while the hand is still drawing.
- A solid or blank layer the pen cannot draw appears with the scene wipe, not as its own wipe beside a layer the pen is still drawing.

## Not verified

- Re-rendering Brightwell or Week 1, and re-grading C087 or C085. Those results stay as recorded.
