# Contributing

Read [`AGENTS.md`](AGENTS.md) first. It is the complete rulebook; this page is the short path.

## Workflow

1. Pick or open an issue. Every change maps to one issue.
2. Branch from `main`: `<type>/<issue>-<slug>` (`feat`, `fix`, `chore`, `docs`).
3. Make the change. Update the PRD-linked docs or add a decision record in `docs/decisions/` if scope or architecture moves.
4. Add `changes/<issue>.md` describing the change for a user. Do not touch `package.json` or `CHANGELOG.md`, and do not choose a version.
5. Open a **draft** pull request using the template.
6. When review is complete and draft CI is green, run `npm run finalize:card -- <issue>`. It runs the QA gate, rebases, assigns the version, and commits.
7. Push, mark the pull request ready, and merge.

If another pull request merges first, run `finalize:card` again. Never keep a version number another card has taken.

## Fragment format

```markdown
### Added

- One bullet per user-visible change.

### Breaking changes

None.
```

Allowed change headings: `Added`, `Changed`, `Fixed`, `Deprecated`, `Removed`, `Security`.

## Commit messages

Short imperative subject, issue number in the body. One logical change per commit.

## Documentation-only changes

Batch them into one card, or open a pull request labeled `no-version-bump` that touches only `docs/` and root `*.md` files and has no fragment.
