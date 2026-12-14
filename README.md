# Animation Studio

An original, AI-powered whiteboard animation studio: stroke-accurate drawing, a real timeline, one deterministic engine for preview and export, and cloud rendering. Built by G.Holmes Designs LLC.

**Status:** Wave 1 internal production pilot is on `main`. The local pipeline covers prepared scene handoff, path proposal and stroke edits, frame-addressable preview, multi-scene project save and reopen, narration cues, frozen render snapshots, and narrated 30 fps MP4 export at the project's frame size. Not built yet: cloud rendering, the full editor shell, authentication and workspaces, AI generation, billing, a broad asset catalog, 4K export, and copying a video to another frame size. Run the pilot from [`docs/pilot/README.md`](docs/pilot/README.md).

## Documentation

| Document | Purpose |
|---|---|
| [`docs/product/prd-and-technical-blueprint.md`](docs/product/prd-and-technical-blueprint.md) | Requirements baseline: feature inventory, parity matrix, architecture, roadmap, QA strategy |
| [`docs/pilot/README.md`](docs/pilot/README.md) | Internal production pilot: fixed sample, scorecard, and how to run the comparison |
| [`docs/decisions/`](docs/decisions/) | Decision records that supersede or refine the PRD |
| [`AGENTS.md`](AGENTS.md) | Rules for agents and contributors, including version bumps |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Contribution workflow |
| [`CHANGELOG.md`](CHANGELOG.md) | Released changes |
| [`SECURITY.md`](SECURITY.md) | Reporting a vulnerability |

## Requirements

- Node.js 22 or later (see `.nvmrc`)
- Git
- FFmpeg and FFprobe on `PATH` (required for `npm run qa` and narrated MP4 export; see [decision 0011](docs/decisions/0011-narrated-mp4-export.md))

## Common commands

```bash
npm run qa                          # full QA gate
npm run serve                       # local studio page (127.0.0.1, see docs/pilot/README.md)
npm run version:next                # next version, computed from origin/main
npm run finalize:card -- <issue>    # assign a version after QA passes
npm run check:version-bump          # release gate used by CI
node scripts/produce.mjs <plan.json> # plan to exported, scored cut (docs/pilot/production-plan.md)
```

## Versioning in one paragraph

Pull requests start as drafts with a single `changes/<issue>.md` fragment and no version. After review and a passing QA run, `finalize:card` rebases onto the latest `main`, assigns the next version, writes the changelog entry, and commits. Versions are assigned late and only once, so several agents can have pull requests open at the same time without colliding. Full rules are in [`AGENTS.md`](AGENTS.md#versioning).

## License

Proprietary. Copyright (c) G.Holmes Designs LLC. See [`LICENSE`](LICENSE).
