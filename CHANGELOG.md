# Changelog

## 0.0.2 (2026-12-01)

The plugin's methods, its OpenCode range and its runtime dependencies are unchanged from 0.0.1, and no change below
breaks an install.

- The plugin adopts plugin-contract v0.1.1: a status list records an account's sign-in, sign-out or new sign-in need as
  one event in the contract's envelope, and a state that has not changed writes nothing.
- The development tree resolves `cross-spawn` to 7.1.2, past GHSA-ghv9-86vm-4v8m; `dist/` does not carry it.
- A release's `SHA256SUMS` names each file by its bare name, so `sha256sum -c SHA256SUMS` passes in the folder a person
  downloads.

## 0.0.1 (2026-12-01)

The plugin's code, its tests, its OpenCode range and its dependencies are unchanged from 0.0.0, and no change below
breaks an install.

- `README.md`, which ships in the tarball, takes the standard's sections: what the plugin does, its contract, its
  highlights and a 30-second start, and pins `v0.0.1` in its install line.
- The README states the repository's contract: who the plugin is for and not for, what it publishes and consumes, and
  who runs it.

## 0.0.0 (2026-11-25)

Metaview is an OpenCode plugin on plugin-contract v0. It registers Metaview's MCP server once per account alias
(`metaview`, `metaview-<alias>`), passes the vendor's 68 tools through, and adds the contract's `status`, `probe` and
`events_list` reads for the `metaview.conversations` source.

- `status` reports the version, OpenCode host, every alias and the next step; `probe` names the signed-in owner.
- `events_list` lists recruiting conversations as metadata-only `meeting` events, oldest first, with a cursor that is a
  total order on `(occurred_at, external_id)`; a page completes a same-start tie group before it is cut, and all reports
  in a scope are merged before the page is cut, so conversations are not lost at a boundary.
- The plugin's three skills are loaded from `skills/` and registered through OpenCode's skill domain; a real-host test
  checks the exact ids on OpenCode 2.4.1.
- Accounts are the contract's `mcp` mechanism, one server per alias, with `account` on every method that takes one.
- The manifest declares no actions and no bus events: every change is the vendor's own MCP tool, under its own
  permission action.
