# 0013. Run the pilot studio as a per-machine local server with no new dependencies

Status: accepted

Date: 2026-11-10

PRD sections affected: §15 Stage 1 editor shell, PM-01 (local operator surface), CE-01 (one engine for preview/export)

## Context

Card C016 asks for a browser page where an operator opens a saved pilot project, previews it, and exports a narrated MP4 without running terminal scripts. The PRD describes a future cloud editor and hosted render workers. Wave 1 is an internal production pilot on one machine. Adding a web framework, bundler, or npm HTTP stack would expand the dependency surface for a page that only needs to list folders, call existing `ProjectSession` / `ProjectPreview` / `exportNarratedMp4` paths, and serve static assets.

## Decision

1. **Per-machine local server.** The pilot studio is `npm run serve` → `scripts/serve.js`, a `node:http` server that serves a static page from `studio/` and JSON APIs under `/api/*`. It is not the cloud service in the PRD.
2. **Localhost only.** The server binds to `127.0.0.1` (override host is not offered). It is not reachable from other machines. Default port is `3847`, overridable with `PORT`.
3. **No new npm packages.** Routing, static files, validation and PNG encoding for preview use Node built-ins and code already in this repository. No bundler and no front-end framework.
4. **Configured projects folder.** Projects are read from `STUDIO_PROJECTS_DIR` (default `<repo>/projects`, git-ignored). A project id resolves only to a direct child folder of that root; traversal returns not found.
5. **Reuse the existing engines.** Open/load/migrate/validate go through `ProjectSession`. Preview frames go through `ProjectPreview` / `renderFrame`. Export freezes a snapshot then calls `exportNarratedMp4`. The working `project.json` is not rewritten by open, preview or export.

## Consequences

- C017 can detect this process via `GET /api/status` (`app: "animation-studio"`, version, projects folder) before attaching a desktop shortcut.
- Remote access, HTTPS, accounts and cloud rendering stay out of scope until a later decision.
- Operators must place saved pilot projects in the configured folder (or set `STUDIO_PROJECTS_DIR`) before the page can list them.
