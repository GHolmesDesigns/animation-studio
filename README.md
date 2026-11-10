# Animation Studio

An original, AI-powered whiteboard animation studio: stroke-accurate drawing, a real timeline, one deterministic engine for preview and export, and cloud rendering. Built by G.Holmes Designs LLC.

**Status:** planning complete, implementation not started. The next step is Stage 0, two risk spikes (stroke extraction and render parity) before the full build is committed.

## Documentation

| Document | Purpose |
|---|---|
| [`docs/product/prd-and-technical-blueprint.md`](docs/product/prd-and-technical-blueprint.md) | Requirements baseline: feature inventory, parity matrix, architecture, roadmap, QA strategy |
| [`docs/decisions/`](docs/decisions/) | Decision records that supersede or refine the PRD |
| [`AGENTS.md`](AGENTS.md) | Rules for agents and contributors, including version bumps |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | Contribution workflow |
| [`CHANGELOG.md`](CHANGELOG.md) | Released changes |
| [`SECURITY.md`](SECURITY.md) | Reporting a vulnerability |

## Requirements

- Node.js 22 or later (see `.nvmrc`)
- Git

## Common commands

```bash
npm run qa                          # full QA gate
npm run version:next                # next version, computed from origin/main
npm run finalize:card -- <issue>    # assign a version after QA passes
npm run check:version-bump          # release gate used by CI
```

## Versioning in one paragraph

Pull requests start as drafts with a single `changes/<issue>.md` fragment and no version. After review and a passing QA run, `finalize:card` rebases onto the latest `main`, assigns the next version, writes the changelog entry, and commits. Versions are assigned late and only once, so several agents can have pull requests open at the same time without colliding. Full rules are in [`AGENTS.md`](AGENTS.md#versioning).

## License

Proprietary. Copyright (c) G.Holmes Designs LLC. See [`LICENSE`](LICENSE).
