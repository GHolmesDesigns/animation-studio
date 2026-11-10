# Security Policy

## Reporting a vulnerability

Report vulnerabilities privately through GitHub: **Security tab → Report a vulnerability** on this repository. Do not open a public issue for a security problem.

Include the affected area, steps to reproduce, and the impact you observed. Expect an acknowledgment within three business days.

## Scope

The application, its render and media workers, the provider layer, and the build and release tooling in this repository.

## Handling rules for contributors

- Never commit credentials, tokens, keys, database files, or logs.
- Treat every upload and every AI provider response as untrusted input.
- Tests never call real providers. See [`AGENTS.md`](AGENTS.md#security).
