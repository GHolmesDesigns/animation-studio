# 0077. Wave 13 brings a scene's artwork and narration into a studio project

Status: proposed

Date: 2026-12-02

PRD sections affected: AN-01 (trace into pen paths), AU-01 (one project WAV), TL-03 and TL-04 (time scenes and objects to that narration), RN-03 (an automated 1080p MP4 check); cites [0076](0076-wave12-compose-writes.md), [0004](0004-layer-bounds-and-psd-handoff.md), [0032](0032-draw-order-from-layer-names.md), [0039](0039-local-narration-transcription.md), [0047](0047-propose-scene-cues-and-object-words-from-the-narration.md), [0048](0048-start-a-closing-scene-with-no-words-by-rule.md), [0051](0051-dense-scene-fit-drawing-share.md), [0064](0064-wipe-between-scenes-and-hold.md), [0067](0067-dense-scene-finish-trace-longest-faster.md), and [0069](0069-c097-start-rule-cue-before-word-wipe-layers-at-word.md). It does not edit them or the PRD.

## Context

Wave 12 added the first Compose writes and a blank project from workspace home (decision 0076). An animator still cannot fill that project from artwork and narration without the command line. `produce` already imports layered PSD groups, traces layers into pen paths, transcribes a WAV on this machine (decision 0039), and times scenes and objects from the narration. Wave 13 brings that path onto the local studio.

The Wave 13 milestone already exists on GitHub as "Wave 13 - Bring a scene's artwork and narration into a studio project" (milestone 13). Its description names this decision. It holds C122–C131 (issues #259–#268). This record links that milestone; it does not create a second one.

## Decision

1. **Wave 13 fills a studio project from one layered PSD and one narration WAV.** It covers importing one scene group from a layered PSD into a project scene; tracing that scene's layers into pen paths by the same steps `produce` runs; attaching a narration WAV and transcribing its words on this machine; timing scenes and objects to the narration by the rules `produce` uses (decisions 0047, 0048, 0051, 0064, 0067, and 0069); and an automated check from New project to an MP4.
2. **These stay out of Wave 13.** PNG or SVG uploads, an asset library, per-layer path review from Compose, undo (Wave 14), scale and rotate (Wave 15), and Stage 1 accounts.
3. **Shared steps stay shared.** Tracing and narration timing call the same functions `produce` calls, so a scene made in the studio draws and times like one made by `produce`. This wave does not change those rules.
4. **Stage 1 stays out.** No authentication, cloud workspaces, templates, or brand kits. Compose select-and-translate and the blank New project stay as Wave 12 left them.

## Consequences

- Milestone 13, "Wave 13 - Bring a scene's artwork and narration into a studio project", is the milestone for this decision. It already lists C122–C131.
- Cards C122–C131 record this scope, import a PSD scene group on the studio API, import it from the Compose Uploads tab, trace layers on the API and from Compose, attach and transcribe narration, time the project on the API and from Animate, and prove New project reaches an MP4. Dependency order: C123 after C122; C124 and C125 after C123; C126 after C124 and C125; C127 after C122 (it can run beside C123–C126); C128 after C127; C129 after C125 and C127; C130 after C128 and C129; C131 after C124, C126, C128, and C130.
- Later waves can add undo (Wave 14) and scale and rotate (Wave 15) without replacing this import, trace, or narration path.

## Not verified

- Whether Bulb & Board would accept the C099 cut.
