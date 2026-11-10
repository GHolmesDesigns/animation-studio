# 0010. Freeze approved render inputs as a self-contained snapshot beside the project

Status: accepted

Date: 2026-11-10

PRD sections affected: RN-01 (job inputs), RN-04 (version-tied render), RN-09 (preflight), 10.6 render pipeline step 1, W10, FR-RN-1

## Context

Card C008 asks the studio to select an approved project revision later and recover the exact inputs used for that cut. Decision 0008 reserved `renders/` beside the editable project and promised that load never reads it and save never writes it. C009 will export only from a validated snapshot. The pilot has no cloud version history and no text fonts yet, but the freeze still needs to pin engine identity, fonts (empty when unused), narration, approved stroke plans, and export settings.

## Decision

1. **Self-contained bundle under `renders/<id>/`.** Freezing copies scene handoffs and assets, narration WAV bytes, and any supplied font files into a new folder. The snapshot document is `snapshot.json` (`kind: animation-studio-render-snapshot`, schemaVersion 1). Load resolves only that folder; it never reads `project.json` or `scenes/`.
2. **Immutable once written.** An existing snapshot id is refused. Freeze never rewrites `project.json` or `scenes/`. Project save continues to leave `renders/` alone (decision 0008).
3. **Approval and resolution before accept.** Every scene must carry an approved plan that matches the current stroke plan; every referenced asset and narration digest must resolve. `preflightFreeze` lists blockers (`snapshot.unapproved`, `source.missing`, `narration.missing`, `snapshot.unsaved`, …) without writing. A failed freeze leaves the open project pointer unchanged.
4. **Pinned engine and fonts; export settings kept.** The snapshot records package name/version plus SHA-256 digests of `timeline.js`, `render-frame.js`, and `mix-plan.js`, a `fonts[]` list (empty for the stroke-only pilot), and pilot export settings (1920×1080, 30 fps, mp4/h264/aac, 600 ticks/s). `inputIdentities` stores stable digests of manifests, draw order, timing, cues, narration and fonts for before/after comparison.
5. **No project schema bump.** The editable document stays at schema 2. Snapshot schema is separate so freeze/export can evolve without migrating every project folder.

## Consequences

- C009 can export from `loadRenderSnapshot` without depending on later edits to the working project.
- Revising cues or stroke plans after freeze does not change the frozen input identities.
- Adding real fonts later is a snapshot-schema concern (copy under `fonts/` and pin digests); no font files are introduced by this card, so `docs/licenses.md` is unchanged.
- Snapshot schema changes need a decision record and tests; they do not require an archived project fixture migration.
