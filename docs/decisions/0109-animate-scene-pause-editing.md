# 0109. Edit the pause for every scene in Animate

Status: accepted

Date: 2026-12-16

PRD sections affected: AN-04, TL-02

## Context

The selected-item panel replaces the scene forms. The proposed last-scene-only
pause field would hide existing pauses on earlier scenes and make them impossible
to edit in Animate.

## Decision

Show Pause at the end for every selected scene. Save changes on Enter or when
leaving the field, using the existing scene hold operation.

## Consequences

Existing pauses remain editable and visible. Selecting a scene leaves the
project unchanged.
