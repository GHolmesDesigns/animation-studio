# 0052. A whole video grades every word-anchored object's start

Status: accepted

Date: 2026-11-20

PRD sections affected: TL-04, AN-06

Extends [0041](0041-c056-wave4-sync-conflict-policy.md) and [0045](0045-wave4-pen-waits-and-narration-pacing-reported.md). Built by C075 ([#158](https://github.com/GHolmesDesigns/animation-studio/issues/158)). It does not change the 15-frame tolerance, the pen-wait rule, or which rows a run without `--whole-video` writes.

## Context

`sync-targets.md` lists approved starts for the excerpt's scenes 003–005 only. A whole Week 1 video therefore leaves every object in scenes 001, 002 and 006 as "no sync target", and none of them is graded. The same table's approved-start column is on the excerpt's timeline, so on a Week 1 report it does not say when the object starts in that video. Decision 0049 recorded that gap. C069 already supplies each scene's reference start from `--reference`.

## Decision

1. **The rule applies only with `--whole-video`.** A run without the flag is unchanged, byte for byte, including the excerpt table and the approved-start columns.
2. **Every object with a word anchor is gated.** Its video start is compared with that word's start. The tolerance stays 15 frames (decision 0041). The excerpt table is not consulted, so an object the table leaves ungated is graded when it has a word.
3. **A drawing that waited for the pen is listed and not graded** (decision 0045). An object too small to measure stays N/A. A missing video start, or a tie to more than one word, still fails.
4. **An object with no word reads "not tied to a word"** (`not-tied`, result N/A) and is not graded. Week 1's scene 007 is this case. It is still not graded against a word.
5. **The approved-start columns are left out** of a `--whole-video` report. `approvedStartFrame` and `approvedDriftFrames` are null. `objectStartPolicy` keeps decision 0041's gate, sets `excerptTable` to `not used`, and has no reference comparison. A scene's reference start remains the one `--reference` prints (C069).

## Consequences

- Scenes 001, 002 and 006 get a graded start row, or a pen-wait row, for each word-anchored object. Scene 007's objects read "not tied to a word".
- On a `--whole-video` run, scenes 003–005 no longer show the excerpt's approved starts. Their word gate is unchanged for objects the table already gated.
- No gate value changes. The six whole-video checks (C069) still sit beside the scene results and change none of those rows.

## Not verified

- Whether the newly graded rows pass. That is the Week 1 re-score, not this rule.
