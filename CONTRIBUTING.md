# Contributing

Thanks for your interest in contributing! This project aims to globally integrate MCP server and CLI utilities.

Local development

- Node.js 18+ recommended
- Install deps: `npm install`
- Run tests: `npm test`
  - No API address or key is needed. Live Docker and Hostinger tests are skipped unless you configure them.
- Start MCP server: `OPENAPI_SPEC_FILE=specs/sample-openapi.json npm run mcp:openapi`

Code style

- Keep changes minimal and focused
- Avoid committing secrets; use `.env` and `.env.example`
- Prefer async/await and small, testable functions

Security

- Use short‑lived API keys for testing
- Do not log request bodies or headers
- See `SECURITY.md` for hardening options and logging controls

- Repo layout conventions
  - Place bundled example OpenAPI specs under `examples/specs/` (these may be linted and referenced by examples and docs).
  - Place local/vendor/private specs under `specs/` and reference them explicitly in configs (e.g., `examples/services.example.json`).
  - Put ad‑hoc or helper scripts under `examples/scripts/` rather than the project root.
  - Avoid adding large binary artifacts to the repo; prefer linking or generating at build/test time.

