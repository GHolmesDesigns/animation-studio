# 0008. Save the pilot as a versioned local project document, validated before replace

Status: accepted

Date: 2026-11-10

PRD sections affected: PM-03, PM-06 (manual save only), W11, 12.1–12.3, FR-PM-1

## Context

Card C006 asks an animator to save a small multi-scene project locally and reopen it for a revision with approved edits intact. C002–C005 opened, previewed, proposed and corrected a single scene in session memory; decision 0007 left writing corrected paths, the approved plan and the project document to this card. The PRD's full cloud project store, autosave and version history are out of scope for the pilot.

## Decision

1. **One on-disk format.** A project folder holds `project.json` (schemaVersioned editable document), `scenes/<sceneId>/` (each scene's handoff assets and current stroke-plan `handoff.json`), and optionally `renders/` for frozen render snapshots. Load never reads `renders/`; save never writes into it. A folder with only `renders/` is refused as not editable.
2. **What the document preserves.** Scene array order is the scene order. Each scene entry stores a relative source directory and manifest hash, authored stroke timing (`startTicks` / `endTicks` / `durationTicks`), and approval state (`unapproved` or an approved plan that must match the stroke plan). Layering and editable paths live in the scene handoff the entry points at.
3. **Authored timing.** Saving records the timeline the engine currently resolves (decision 0005) as authored data on the project. Reopen plays back those ticks with geometry from the saved stroke plan (`timelineFromAuthored`). A revision re-authors timing from the engine before the next save. Timing cards may later replace derivation; the project already stores ticks so reopen does not silently change.
4. **Validate before replace.** `ProjectSession.open` and `save` load the whole project only after the document schema, every scene handoff and every required file succeed. A missing scene file, hash mismatch, unsupported `schemaVersion` / `kind`, or approval that disagrees with the stroke plan leaves the open project exactly as it was and returns the errors.
5. **Forward migrations.** Reading always runs `migrateProjectDocument` up to the current schema. Schema 1 is the first on-disk format; `fixtures/archived-projects/v1/` locks it. Every later schema bump adds a migration step and keeps an archived fixture that must still open.
6. **No cloud, no crash recovery, no history UI.** Manual save and load only. Autosave queues, collaboration and version-history UI stay out of scope.

## Consequences

- Corrected paths and approved plans survive close/reopen for the pilot without a database.
- Frozen renders can sit beside a project for comparison without becoming the editable source.
- Changing the saved schema is a breaking change for existing project folders and must ship a migration plus an archived-fixture test.
- No new dependency, font, asset or music track, so `docs/licenses.md` is unchanged. The archived fixture reuses the original synthetic prepared-scene art.
