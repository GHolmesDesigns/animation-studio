# 0108. Inspect a covered scene in Animate

Status: accepted

Date: 2026-12-16

PRD sections affected: AN-14, TL-01, TL-02

## Context

When scenes overlap, the project preview and export show the later scene in
list order. Selecting a covered scene in the timeline would otherwise show
the covering scene at the selected start.

## Decision

When a selected scene is covered at its start, show a labeled, read-only
inspection of that scene using the existing preview renderer. Play, scrubbing
and stepping return to the normal project preview. Scene inspection bypasses
the project-frame cache and never changes the project or the export resolver.

Keep one Scenes track. Stack intersecting scene hit areas within the track so
each remains reachable by pointer as well as keyboard. Preserve their time
positions and the lengths shown on the blocks.

## Consequences

An inspection can show a scene that does not appear at that instant in the
video. The label identifies this state and explains how to return to the video.
The Scenes track can grow taller when block hit areas intersect.
