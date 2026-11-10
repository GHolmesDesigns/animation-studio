# Change fragments

One file per card: `changes/<issue>.md`. Present only while the pull request is a draft.
`npm run finalize:card -- <issue>` converts it into a `CHANGELOG.md` entry and deletes it.

```markdown
### Added

- What a user can now do.

### Breaking changes

None.
```

Allowed headings: Added, Changed, Fixed, Deprecated, Removed, Security, Breaking changes.
Never include a version number. See `AGENTS.md`, section "Versioning".
