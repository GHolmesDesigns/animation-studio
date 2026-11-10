# Repository Guidance

Instructions for every agent and contributor working in this repository. Read this file before changing anything.

## Source of truth

- `docs/product/prd-and-technical-blueprint.md` is the approved requirements baseline. Treat its requirements, matrix IDs (`PM-`, `CE-`, `AS-`, `AI-`, `AN-`, `TL-`, `AU-`, `AD-`, `MA-`, `RN-`, `PL-`), and architecture recommendations as authoritative until a decision record supersedes them.
- Record every architecture or scope change as a short decision record in `docs/decisions/` in the same pull request that makes the change. Never edit the PRD silently to match the code.
- Keep observed behavior, documented capability, assumption, and recommendation distinct, using the PRD's evidence labels (OBS, OBS-DOM, DOC, INF, UNV).
- The product is an original implementation. Do not copy proprietary code, protected assets, names, wording, or interface designs from any reference platform.

## Development commands

- `npm run qa`: the QA gate. Runs the full automated check suite. It must pass before a card is finalized.
- `npm run check:version-bump`: release gate. Infers draft or ready mode from the branch contents; CI passes the mode explicitly.
- `npm run version:next -- [--minor|--patch]`: prints the version the next card would take, computed from `origin/main`.
- `npm run finalize:card -- <issue> [--minor|--patch]`: the only supported way to assign a version. See "Versioning".

Add each new quality check (typecheck, lint, unit, end-to-end) to `npm run qa` in the same pull request that introduces it, so the gate always covers the whole repository.

## Branches and pull requests

- Branch from `main`. One card per branch, named `<type>/<issue>-<slug>`, for example `feat/12-stroke-planner`.
- Types: `feat` (new capability), `fix` (defect), `chore` (tooling, dependencies, formatting), `docs` (documentation only).
- Never put a version number in a branch name, pull request title, issue comment, wave plan, or agent prompt.
- Settle the branch name before opening the pull request. Renaming a head branch closes the pull request.
- Open every pull request as a **draft**. Mark it ready only after finalization (below).
- Several agents may have draft pull requests open at the same time. The versioning rules below exist to make that safe.

## Versioning

The version is a single number in `package.json`, mirrored in `CHANGELOG.md`. A card receives a version only after its QA checks are complete, at merge time, and never earlier. This prevents two concurrent pull requests from claiming the same number.

### While the pull request is a draft

- Add exactly one fragment: `changes/<issue>.md`.
- Do **not** edit `package.json`, `package-lock.json`, or `CHANGELOG.md`. Do not choose or mention a version number anywhere.
- One file per card means concurrent cards never conflict on release files.
- A fragment is user-facing Markdown. It needs at least one Keep a Changelog heading (`### Added`, `### Changed`, `### Fixed`, `### Deprecated`, `### Removed`, or `### Security`) with bullets, and a `### Breaking changes` heading whose content is explicit, including `None.`.
- Fragments describe what changes for someone using the product, not which files moved.

### Finalizing (after QA is done)

Finalize **once**, immediately before marking the pull request ready:

1. Confirm draft-time CI is green and review is complete.
2. Run `npm run finalize:card -- <issue> [--minor|--patch]`. The command, in order:
   1. refuses to run on a dirty working tree;
   2. runs `npm run qa` and aborts if anything fails, so no version is assigned to unverified work;
   3. fetches and rebases onto the latest `origin/main`;
   4. computes the next version from `origin/main`, not from the branch;
   5. updates `package.json` and `CHANGELOG.md`, deletes the fragment, runs `check:version-bump`, and commits.
3. Push, mark the pull request ready, merge.
4. If another card lands first, run `finalize:card` again. Never preserve a version number that another card has taken.

### Choosing the bump

- `--patch` (default): fixes, chores, internal changes, small improvements.
- `--minor`: a new user-visible capability.
- Major: the product is pre-1.0. Moving to 1.0.0 is an owner decision and is not available through `finalize:card`. A change that breaks saved project files or the public project schema must say so under `### Breaking changes` and ships a schema migration.

### Pull request states the CI enforces

- **Draft:** fragment present and valid; `package.json` version equals `origin/main`; `CHANGELOG.md` unchanged.
- **Ready:** no fragment for the card; `package.json` version is strictly greater than `origin/main`; `CHANGELOG.md` top entry matches `package.json`.
- **Exemptions:** pull requests labeled `no-version-bump` that touch only `docs/` and root `*.md` files and carry no fragment; Dependabot pull requests (leave release files unchanged).
- Batch documentation-only edits into one card or one `no-version-bump` pull request rather than consuming several versions.

## Engineering conventions

These carry the PRD's architecture decisions into day-to-day rules.

- TypeScript in strict mode. Validate every external input (API bodies, uploads, provider responses, project documents) against a schema.
- One engine for preview and export. The scene engine is a framework-free package that exposes `resolveTimeline`, `renderFrame`, and `mixPlan`. The editor and render workers import the same pinned build. Do not add a second renderer.
- Time is stored as integer ticks (600 per second). Never store animation time as floating-point seconds.
- The project document is versioned (`schemaVersion`). Every schema change ships a forward migration and a test that migrates archived sample projects.
- Every AI provider sits behind the provider layer. Projects store outputs and neutral parameters, never provider-specific handles. Record provider, model, units, and cost for every call.
- Credits are reserved on submission, committed on success, and released on failure or cancellation.
- Entitlements are enforced server-side on every gated action. Every query is scoped by workspace; cross-tenant access returns "not found" and is logged.
- Rendering must be deterministic: pinned fonts in the worker image, seeded randomness, no wall-clock time.
- Preserve editability. Prefer editable objects and stroke plans over baked raster output.

## Security

- Never commit `.env` files, credentials, API keys, tokens, signing keys, database files, or logs. Use `.env.example` for variable names only.
- Tests must use recorded fixtures or mock providers and must never call a real AI, payment, or storage provider.
- Uploaded media is untrusted. Validate type and size, enforce decompression limits, and process it in a sandbox.
- Check the license of every new dependency, font, asset, and music track before adding it. Record it in `docs/licenses.md`. Avoid GPL components in deployed services unless a decision record approves the deployment model.

## Definition of done

A change is done when:

- its user flow is complete, including validation and error states;
- relevant tests pass and `npm run qa` is green;
- each acceptance criterion in the PRD that the card targets has an automated test or a documented manual check;
- accessibility checks pass for any new interface;
- no secret, real-provider call, or unlicensed asset is introduced;
- the draft pull request carries a valid fragment, and the finalized pull request carries the assigned version.

### Test quality, not quantity

- Name the user outcome and the plausible regression each test detects. Verify stored state, not only status codes.
- For a reproducible bug, show the assertion failing before the fix and passing after.
- No filler assertions, hidden `.only`, silent skips, or broad retries to force green. Document any quarantined test with a reason, an owner, and a re-enable condition.
- Do not lower a coverage threshold to make a branch pass.
- Distinguish local validation, completed remote CI, and owner-run verification in the pull request.

## Working rules for agents

- Verify before deciding: read the relevant PRD section and existing code before changing either.
- Avoid redundant research and duplicate work; reuse what exists.
- Say plainly in the pull request what was verified and what was not.
- Raise unresolved questions in the pull request or an issue instead of guessing past them.
