# Changelog

## Unreleased

### Greenfield sweep

No method, schema, source or action changes.

- **Dead evidence:** `test/fixtures/provenance.json` is deleted. No test, script, kit or document read it; its one
  claim, that the tool list was captured on 2.2.6, is already in `test/fixtures/live-tools.json` and in
  `test/manifest.test.ts`, and the release gate it named does not exist. `test/fixtures/README.md` and
  `docs/development/architecture.md` no longer point at it.
- **Dead config:** `/reports/` is gone from `.gitignore`, and `reports` from the repository-style test's skip list. No
  script or kit writes a `reports/` directory since the v0 rebuild; it was the old copied conformance report's folder.
- **Dead export:** `src/accounts.ts` no longer declares its own `AccountsContext`; it imports the contract's type, so
  there is one definition and no local copy.
- **Docs true to the code:** the account prefix is described as `metaview_` for `default`, not "the first account", in
  `docs/accounts.md`, `docs/configuration.md`, `docs/guides/changes.md` and the two skills; `docs/development/ci.md`
  says Pages is on and the site is served, and `AGENTS.md` names `src/skills.ts` in the layout and the owner as the one
  who cuts releases.

### OpenCode 2.4.5 polish

- **Docs and skills:** every hand-written host label names 2.4.5, not the 2.4.1 the plugin tested before. The
  `test/unit/docs.test.ts` gate now reads the tested release from the manifest and fails on any file that calls an
  untested release the host this repository tests, so the labels cannot drift again.
- **Dead code:** `MCP_URL` is the one endpoint string, used directly instead of through a one-line `mcpServerUrl()`
  wrapper; exports with no reader outside their own file are internal now; the fake server drops an unused alias and
  the option that selected it.
- **Dead docs:** `docs/automations.md` describes the page the handlers answer, and the test tables in
  `docs/development/testing.md` and `AGENTS.md` name the host and account-event suites that exist.
- **Release:** the `release.yml` header states the `sha256sum -c SHA256SUMS` check the reusable release runs before it
  publishes, so the organisation's repository check reads the workflow as verified.
- **Dashes:** the `src/index.ts` header writes "doors 1 to 3", not an en dash.

## [0.0.4] (2026-12-08)

Runs on OpenCode 2.4.5 and plugin-contract v0.4.3, on the reviewed organisation workflows.

- **OpenCode 2.4.5:** `@opencode/plugin` and `@opencode/sdk` move to `2.4.5` in `devDependencies`, and the manifest
  keeps the range `>=2.4.1 <2.5.0` with `tested` now `["2.4.5"]`. The host tests, the conformance fixture and the status
  assertions follow.
- **Contract pin:** `plugin-contract` moves to `v0.4.3`, commit `a1c2ddc6f4337d061285081cb70a884ce8891f90`, over
  `git+https://`, with `dist/index.js` and the NOTICE rebuilt from it.
- **Organisation workflows:** `ci.yml`, `release.yml` and `docs.yml` call the reusable workflows at commit
  `9845d9676dc7424f09171cec82ebefa97e77b88a`, and the inline `brand` job and the Pages `build` and `deploy` jobs set
  `NODE_EXTRA_CA_CERTS: /etc/ssl/certs/ca-certificates.crt` so Node trusts the runner's intercepting CA.
- **Version:** prepared as `0.0.4`, one strict `0.0.1` increment above `0.0.3`, with `package.json`,
  `package-lock.json`, the bundle, the conformance fixture and the install pins moved together.

## [0.0.3] (2026-12-07)

The first release above the `v0.0.2` tag: the plugin keeps the `v0.0.0` wave's layout and ships it as `0.0.3`.

- **Reusable release:** a `v*` tag calls `reusable-plugin-release.yml` at the reviewed commit, with the public runner
  and `contents: write` on the job. It packs the committed `dist/`, writes bare-filename `SHA256SUMS`, checks it with
  `sha256sum -c SHA256SUMS` in the download folder, and creates a non-draft GitHub Release. Nothing publishes to npm.
- **Reusable CI:** `ci.yml` calls `reusable-plugin-ci.yml` for the code gate and keeps the `pack` and `brand` jobs
  beside it; the required `ci` check needs all of them, and `docs` builds the site strictly and proves its faces.
- **Docs typefaces:** every code block, inline code span, key, JSON or log snippet and API example is set in
  self-hosted OpenMono 1.001, and normal text in self-hosted Inter 4.1. The MkDocs theme's font loader is off, so the
  site asks no other host for a font. Each face is pinned by SHA-256 beside its OFL licence.
- **Brand-neutral text:** the repository-style test reads the contract's deny list instead of copying app names, and
  the forbidden allowlist holds no exception. The brand guard runs over the source, docs, skills, tests, scripts and
  changelog, in file names as well as text, and its self-test proves it refuses planted names.
- **Contract pin:** `plugin-contract` moves to `v0.4.1`, commit `ae5b758c92cc6652d8738ce130b766026cfbbabd`, over
  `git+https://`, with `dist/index.js` rebuilt from it. The plugin declares no action, so its manifest is unchanged.
- **Version:** prepared as `0.0.3`, the next `0.0.1` increment above the `v0.0.2` tag, with `package.json`,
  `package-lock.json`, the bundle, the conformance fixture and the install pins moved together.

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
