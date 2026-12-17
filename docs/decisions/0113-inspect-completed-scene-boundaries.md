# 0113. Inspect completed scene boundaries

Status: accepted

Date: 2026-12-17

PRD sections affected: AN-14, TL-01, TL-02

## Context

The last video frame of a scene can still be drawing. Selecting its last
layer or viewing a finished thumbnail then shows an incomplete picture.

## Decision

Extend the read-only scene inspection in decision 0108 to the scene's
exclusive end. At that boundary, request the existing renderer's completed
scene picture and show the exact boundary time. This also applies when the
boundary is the end of the project. Label the inspection in the editor.

Ordinary playback, scrubbing, stepping and export keep their existing frame
range and scene ordering. Returning to them leaves the inspection. Boundary
pictures bypass the project preview cache and never write project data.
