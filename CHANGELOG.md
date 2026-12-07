# Changelog

## 0.0.0 (2026-12-06)

Metaview is an OpenCode plugin on plugin-contract v0. It registers Metaview's MCP server once per account alias
(`metaview`, `metaview-work`, `metaview-personal`), passes the vendor's 68 tools through, and adds the contract's
`status`, `probe` and `events_list` reads for the `metaview.conversations` source.

- `status` reports the version, OpenCode host, every alias and the next step; `probe` names the signed-in owner.
- `events_list` lists recruiting conversations as metadata-only `meeting` events, oldest first, with a cursor that is a
  total order on `(occurred_at, external_id)`; a page completes a same-start tie group before it is cut, and all reports
  in a scope are merged before the page is cut, so conversations are not lost at a boundary.
- The plugin's three skills are loaded from `skills/` and registered through OpenCode's skill domain; a real-host test
  checks the exact ids on OpenCode 2.4.1.
- Accounts are the contract's `mcp` mechanism, one server per alias, with `account` on every method that takes one.
- Every write is Metaview's own MCP tool, under its own permission action. The manifest declares no actions and no bus
  events, as the contract's D12 says for a plugin whose writes are pass-through tools.
- The documentation site is set in self-hosted OpenMono for code and Inter for text, with no external font request.
- The plugin pins plugin-contract v0.4.1, commit `ae5b758c92cc6652d8738ce130b766026cfbbabd`, over `git+https://`, and
  bundles the runtime modules it uses into `dist/index.js`.
