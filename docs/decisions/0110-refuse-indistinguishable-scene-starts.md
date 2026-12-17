# 0110. Refuse indistinguishable scene-start passages

Status: accepted

Date: 2026-12-17

PRD sections affected: AN-06, TL-04

## Context

Choosing a scene-start word in Animate saves opening words for the existing
narration matcher. Repeated passages can remain indistinguishable within the
200-character opening field, so a click cannot always identify one occurrence.

## Decision

When no phrase within the existing field can uniquely identify the clicked
occurrence under the existing matching rules, refuse the choice and explain
that a more distinctive starting word is needed. Leave the project unchanged.
Keep the saved format, phrase limit and timing rules unchanged.

## Consequences

A user can choose a distinguishable word or enter opening words where the
existing matcher can resolve them. A passage that remains indistinguishable
cannot be selected by clicking.
