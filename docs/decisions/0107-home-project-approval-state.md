# 0107. Show pending scene approval on Home

Status: accepted

Date: 2026-12-16

PRD sections affected: 5.1 (PM-01), 8.2

## Context

The home card originally named three states based on narration and matching.
A matched project can still contain unapproved scenes. Export preflight refuses
such scenes, so presenting the project as ready would lead to a failed export.

## Decision

Show **Needs narration** when narration is absent and **Needs matching** when
narration has not been matched. Once matching is complete, show **Needs approval**
if any scene is unapproved, and **Ready to export** when all scenes are approved.
Use the existing saved scene approval and timing data. Export preflight remains
authoritative for other failures, including missing assets.

## Consequences

The fourth text state gives users the next action when approval is pending.
Home remains read-only and the project schema and export checks stay unchanged.
