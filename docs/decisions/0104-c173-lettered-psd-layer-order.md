# 0104. Lettered PSD groups carry draw order

Status: accepted
Date: 2026-12-14
PRD sections affected: AN-05, FR-AS-1

## Context

Decision 0032 derives draw numbers from leading digits. In the studio PSD import, single-letter layer names currently have no draw number and follow PSD stacking order.

## Decision

When every layer name in an imported PSD group is exactly one ASCII letter A–Z (case-insensitive), assign draw numbers A=1 through Z=26. Use those numbers for draw order while preserving each original layer name and its PSD stack position. Duplicate letters, including case variants, share a draw number and are refused by the existing duplicate-number validation before the project is changed. If any layer name is not exactly one letter, use the existing numeric-name behavior for the whole group. This rule applies only to studio PSD import; command-line tools and projects already imported are unchanged.

## Consequences

Lettered layer groups can express draw order without renaming their layers. Mixed and numbered groups retain their existing behavior. No schema migration or new dependency is needed; imported layer draw numbers use the existing handoff field.
