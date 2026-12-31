# Changelog

## [0.0.11] - 2026-12-30

- Unifies README, docs and skills on the `plugin-contract` v0.8.3 allow-by-default permission model: under `options.access: "all"` every non-denied method runs by default unless a user OpenCode rule asks or denies; `ask-changes` prompts before every mutating method; `read-only` denies every mutating method; manifest `effect: "deny"` entries and explicit user OpenCode `ask` or `deny` rules always apply. Paid writes show an unknown credit price on the preview and any prompt.
- Removes stale pre-v0.8.3 forced-ask prose from the README, docs, skills and the package summary.
- Documents all five declared sources and all nine declared actions in the skills, including `metaview.application-review-decide` alongside `metaview.screen-outreach`.
- Aligns the README with the canonical ten-section layout and pins the install snippet to `v0.0.11`.

## [0.0.10] - 2026-12-30

- **Contract:** updates `@we-the-rebel-alliance/plugin-contract` to `v0.8.3` (commit `cccf84a31421717b335bde9f7d06bf86e5a863ec`) and rebuilds `dist/index.js`.
- **Permissions:** adopts allow-by-default permissions under `options.access: "all"`. `ask-changes` asks for mutating methods, `read-only` denies them, and manifest `effect: "deny"` and user OpenCode rules still apply. The manifest keeps its `effect: "ask"` declarations on sensitive tools, paid-effect reads, action commits and account writes; `methodRequiresAsk` is no longer used.
- **Sources audit:** adds `metaview.screens` (snapshot `table` via `list_screens`), `metaview.application-reviews` (snapshot `table` via `list_application_reviews`) and `metaview.reports` (snapshot `list` via `search_reports`), beside `metaview.conversations` and `metaview.conversations.list`. All are private, free metadata reads with secret and contact-like screening; screens and Application Reviews declare the `bus` signal because their commits emit `changed`. No `metaview.candidates` source is added because Metaview has no candidate-list tool: `fetch_candidates` requires identifiers per lookup and candidate lists are context-scoped.
- **Actions audit:** adds `metaview.screen-outreach` (`plan_screen_outreach` then `commit_screen_outreach` via `update_screen_outreach`) and `metaview.application-review-decide` (`plan_application_review_decision` then `commit_application_review_decision` via `give_application_review_candidate_feedback`). Both preview, validate strictly, confirm the signed-in owner and emit `changed` for their declared source; the decision action accepts only the user-stated REJECT or PROGRESS for explicit candidates and never ranks or infers traits. The remaining raw mutations keep their classes and declarations; no action is invented for unsupported tools.
- **Release:** plain `0.0.10` version and `v0.0.10` tag; documentation, skills, conformance fixture, bundle and licence notices updated for the release.

## 0.0.9 (2026-12-28)

- **Contract:** updates `@we-the-rebel-alliance/plugin-contract` to `v0.8.1` (commit `ac7885054679c116c4df5633dfd6a258063fd324`) and rebuilds `dist/index.js`.
- **Added accounts:** inherits `plugin-contract` `v0.8.1` dynamic account profile validation and status aggregation.

## 0.0.0-beta.7 (2026-12-28)

- **Contract:** updates `@we-the-rebel-alliance/plugin-contract` to `v0.0.0-beta.7`, commit `3a916c63e9f3696ad9be5793f2ce54d6eda71444`, and rebuilds `dist/index.js`.
- **Execution timeout:** sets a 120-second `timeout.execution` limit (`EXECUTION_TIMEOUT_MS = 120_000`) on every registered Metaview MCP server.
- **Status owner and host state:** caches each account's verified owner in plugin storage alongside the host's active credential identifier (cleared on sign-out or account change). When a restricted session cannot call `get_user_context`, `status` reports the host's live MCP server state and returns the persisted owner only when the active credential matches.

## 0.0.0-beta.6 (2026-12-27)

- **Contract:** updates `@we-the-rebel-alliance/plugin-contract` to `v0.0.0-beta.5`, commit `3081bcae078bbaa07cdee097e6dc96427004bce5`, and rebuilds `dist/index.js`.
- **OAuth:** forwards the full validated `options.oauth` value (including `clientId` when configured) so the authorization page reads client metadata from the configured document. If you signed in previously with a dynamically registered client, sign in once more so token renewal uses the configured client document.

## 0.0.0-beta.5 (2026-12-27)

`v0.0.0-beta.5` includes the following updates:

- **Contract:** pins `@we-the-rebel-alliance/plugin-contract` `v0.0.0-beta.4`, commit
  `df67af905f984eb7d88ec2eae63bedfa25e61bc2`, over `git+https://`.
- **Owner-bound cursors and action plans:** binds `events_list` cursors and stored action plans to a one-way digest of
  the provider owner id, returning `CURSOR_INVALID` or `PLAN_INVALID` if a different owner signs in under the same
  alias.
- **Configured plugin name in error strings:** provider error messages and next steps use `options.plugin` instead of a
  hardcoded plugin name.
- **OAuth redirect URI option:** accepts `options.oauth`, validates it with `oauthClientOptions` (refusing client secrets
  and explicit ports), and passes only `{ redirectUri }` to `openCodeOAuthConfig` for dynamic client registration.
- **Quiet skills until connected:** registers skills through `createQuietSurface` gated by `hasConnectedAccount`,
  updating on account status changes and disposing on teardown.
- **Dynamic accounts (`accounts_add` and `accounts_remove`):** adds runtime account slot management backed by
  `createDynamicAccountsManager` with manifest declarations `class: "admin"`, `effect: "ask"`, `accounts: "none"`.
  Handlers return unwrapped objects (`{ alias, name, addedAt, [label], [ownerId], problems }` and
  `{ alias, name, removed: true, problems }`) with optional fields omitted when absent, and throw canonical
  `SourceError` refusals on error.
- **`retryAfterSec` preservation:** preserves valid non-negative `retryAfterSec` values from upstream failures on
  `RATE_LIMITED` `SourceError` responses.
- **Conformance evidence:** adds `ownerSwap` and `isolation` cases to `fixtures/conformance.json`.

## 0.0.0-beta.4 (2026-12-27)

`v0.0.0-beta.4` includes the following updates:

- **Empty initial page cursor:** when an initial `events_list` read returns no conversations, its cursor stays anchored
  at the requested window start (`since`, or the default 24-hour lookback) instead of jumping to `now`, so conversations
  that started near `now` and finish indexing afterwards are returned on the next incremental read.
- **`metaview.snippet` event binding:** removes `appliesTo.events` from `metaview.snippet` while keeping
  `appliesTo.sources: ["metaview.conversations"]`, because `create_snippet` requires an integer `conversationId` and
  explicit `startMs`/`endMs` clip bounds that metadata-only `meeting` events do not carry. `metaview.notes` remains
  bound to `meeting` events.

## 0.0.0-beta.3 (2026-12-27)

- **Contract:** moves to `plugin-contract` v0.0.0-beta.3, commit `adf52f959f68bab604d8a28c457f7d60a1517986`.
- `v0.0.0-beta.3` moves the reusable release workflow pin to `676c58ee37ae4d3661ffca68150f37bfe84adabc`.
- Adds a test verifying `update_screen_outreach` asks with its warning disclosure and sends nothing when declined.

## 0.0.0-beta.2 (2026-12-27)

- Sign-in instructions name `/mcps` and `opencode mcp auth <server>`.
- `status` reports a server that is still connecting as such and writes no account event for it.

## 0.0.0-beta.1 (2026-12-27)

- **Contract:** moves to `plugin-contract` v0.0.0-beta.2, commit `e6eb2d0715665d27fbe5f921171c5de224d2c3bd`.
- **Storage of previews:** the content of a preview is deleted from the local file when its commit ends, or at the next
  preview or start after its 15 minutes if nobody commits it. The answer of a successful commit stays for at least seven
  days, so a repeated commit gets the same answer and nothing runs twice.

## 0.0.0-beta (2026-12-27)

- **Contract:** moves to `plugin-contract` v0.0.0-beta.1, commit `db6f0b6c3d407022e0ec8527df9063589a33fc10`.
- **OpenCode 2.6.7 baseline.** Bump the supported OpenCode version from `2.6.6` to `2.6.7` with `tested: []`.
- Move the contract pin to `plugin-contract` `v0.0.0-beta`, commit `f69c3b5ae77c52546e5e6c0a2def611dfeb46ec0`, and
  follow it in `README.md`, the contract reference and the pin assertions.
- **Manifest v2.** Set the package version to `0.0.0-beta`, `capabilities.version` to 2 and
  the exact OpenCode host to `2.6.6` with an empty `tested` list, and pin `@opencode/plugin` and `@opencode/sdk` to
  `2.6.6`. Classify both private `meeting` sources, declare the feed's `bus` signal, convert actions to combined
  `effects` and drop unsupported reversibility claims. Refresh the skills, sign-in copy and generated docs for host
  owned sign-in, personal interview data, aggregate versus individual reads, ATS scope, confirmed changes, and refusal
  of ranking and unintended sharing.
- **Metering hardening.** Keep both metadata sources `cost: { class: "free" }` with regression tests that their
  `search_conversations` calls pin `fields` to `default:start_time`, `default:candidate` and `default:interviewer`,
  including on report-scoped reads, so they generate no summary and evaluate no `AI:*` field; classify passive
  reads of stored data and metadata as open reads, while `search_conversations`, `group_conversations` and
  `get_chart_data` keep class `read` and carry `effect: "ask"` because summaries or AI field evaluation can draw plan
  or shared credits. Force a fresh question on credit-spending and immediate-reranking raw mutations
  (`enrich_candidate_contacts`, `manage_notes_sources`, `run_job_post_checks`, `give_sourcing_feedback`,
  `update_screen_outreach`, `update_application_review_icp`, `restore_application_review_icp`). Give typed previews
  structured costs: `{ class: "free", note }`, `{ usd_micros: 0, kind: "bound" }` for a company-context-only screen plan, or `{ kind: "unknown", unit: "credits", note: "Metaview publishes no
  per-call price" }`; paid notes, Reports, sourcing and scoring screen-plan commits ask freshly before running, and
  snippet, AI field, job post suggestion and company-context-only screen plan stay available. Credits are never
  converted to dollars, no zero-dollar placeholder is used for a paid call, and docs and skills describe the cost and access rules. A
  follow-up review pinned explicit metadata fields on report-scoped reads, removed unreachable dispatch code and stale
  commit descriptions, verified tool description and namespace budgets, and added skill routing across neighbouring tools.
- **Review hardening.** Classify `update_application_review_rules` as `admin` (`effect: "ask"`), keep `effect: "ask"`
  on the seven action-backed vendor tools (the vendor's own tool required confirmation; the action shows more before you decide,
  `read-only` still refuses them, and a commit asks once), and make each typed `commit_*` host-asked with
  `effect: "ask"` and keep the contract's single-use plan journal and replay, with deterministic request keys where the
  vendor supports them;
  reconcile the skills, security notes and configuration for those rules and the shared host boundary; use exact
  provider participant subjects for owner and actor ids under `identityService: "metaview"`, with no slug collisions,
  email-like values, name-as-id or organization fallback; keep refused sensitive ids in cursors only as one-way
  digests; screen every event field, including actors, ids and links, for credentials; keep scope reporting truthful by
  not claiming verified OAuth scopes; correct live-tools provenance for its six offline signature-only entries with
  missing schemas; mark the generated conformance fixture synthetic with `accounts.real: false`; fix `search_reports`
  skill arguments and the candidate-brief title versus stage wording. A second static review tightened identity and
  cursor boundaries: a missing digest cursor anchor is refused as `CURSOR_INVALID` rather than skipping same-start
  peers, contact-like phone values and conversation ids are withheld alongside emails while exact opaque and numeric
  provider ids remain ids, refused ids hash contact-like values, and docs and skills state that raw mutation access
  comes from generated agent permission rules and that no action-grant or durable execution verifier is wired.

## 0.0.8 (2026-12-21)

Wave 4 (`#73`) gives the plugin a conversations table snapshot and seven typed actions that preview a change and then
commit it, and brings the pass-through tool list and its parameter shapes up to Metaview's live catalogue.

- **A conversations table.** `metaview.conversations.list` is a private, free `table` snapshot over the same two
  Metaview reads, newest first: id, start, candidate, interviewer, transcript and link, at most fifty rows and its own
  64 KB (separate from the feed's 256 KB), with `truncated` when either bound left more behind. A row holding a secret
  in an id, a name or a link path is dropped before any cell is cut, a link with a port or an over-long path answers
  `null` and is never truncated, and a start that is not a full ISO timestamp with a zone and a real calendar day
  answers `null`.
- **Seven typed writes.** `metaview.notes`, `metaview.snippet`, `metaview.report-message`, `metaview.ai-field`,
  `metaview.sourcing-search`, `metaview.job-post-suggestion` and `metaview.screen-plan` each preview a change and then
  commit the plan it answered, running the one Metaview tool the action declares. Every parameter is validated in the
  preview and again in the commit, against Metaview's own names. A commit answers the contract's `{ output, trust }`
  envelope, every change sentence is clamped to 500 characters, and a plan whose JSON would reach the contract's 64 KB
  limit is refused as `INPUT_INVALID` before it is stored.
- **The live tool list, 73 tools.** The pass-through rows follow Metaview's live catalogue: `create_report` is gone, and
  `get_report`, `send_reports_message`, `list_referral_candidates`, `list_referral_searches`, `request_referrals` and
  `start_referral_search` are declared with their truthful classes. A saved report is now one message to the Reports
  agent: `plan_report_message`, then `commit_report_message` with `send_reports_message`.
- **Live parameter shapes.** `generate_notes` takes `conversation_id` as a string, and `create_snippet` bounds its
  integer `conversation_id` at `2147483647`, as the live tools document.
- **One bus event.** A commit emits `changed` only for the source its write reaches: `metaview.conversations` after
  notes and a snippet. A Reports message, an AI field, a sourcing message, a job post suggestion and a screening plan
  change neither declared source and emit nothing.
- **`submit_feedback` stays the vendor's own tool.** It keeps its `effect: "ask"`, and no action or commit names it.

## 0.0.7 (2026-12-20)

- Export `presentation.v1.json` and the SVG and PNG icons for neutral and branded hosts.
- Pin `plugin-contract` `v0.10.0`, commit `2b82d278d07186852382fba26b51f974f3529466`.
- Check the connection metadata and exported artwork in the packed plugin.

## 0.0.6 (2026-12-19)

- **OpenCode 2.6.4 and contract pin (`v0.9.0`):** upgrades `@opencode/plugin` and `@opencode/sdk` to `2.6.4`, sets `host.opencode` to `>=2.5.1 <2.7.0` (`tested: ["2.6.4", "2.5.1"]`), and pins `@we-the-rebel-alliance/plugin-contract` (`plugin-contract` v0.9.0) at commit `d4a0d0db5b48e06d883555ab9fb39ba94e6c692a` over `git+https://`.

## 0.0.5 (2026-12-14)

Moves the plugin to OpenCode 2.5.1 and plugin-contract v0.6.0, applies the organisation's repository standards, and
makes `submit_feedback` ask before it can run. No other manifest method changes.

- **OpenCode 2.5.1.** `@opencode/plugin` and `@opencode/sdk` move from 2.4.5 to 2.5.1, and
  `capabilities.plugin.host` becomes `>=2.4.5 <2.6.0` with `tested: ["2.5.1"]`. The host tests, the pack check and the
  recorded status answer follow.
- **`submit_feedback` asks first (decision 0060, phase 0).** The pass-through method carries `effect: "ask"`, so
  `rulesFor(manifest, "all", aliases)` emits `ask` for `metaview_submit_feedback` and every alias's action. The tool
  therefore cannot run silently at `access: "all"`: a person approves it each time. `test/unit/policy.test.ts` proves
  the rule and the evaluated effect at every access level.
- **Multi-account reconciliation & `plugin-contract` 0.8.0.** Updates the contract pin to `v0.8.0`
  (`97fdf34a7deb0aebacf364b94174312a9ed41eff`), adds explicit `"accounts": "none"` on all 68 `mcp:*` pass-through
  methods, adds `accounts_list` (`accounts: "none"`) returning every configured alias with its server, non-secret label
  and `active` state without mutating active credentials, and wires per-alias `revoke` cleanup and disconnect watching.
- **`plugin-contract` 0.6.0.** The pin moves from the tag `v0.5.0` to the tag `v0.6.0`, which names the commit
  `b3af392c48abf670a85706b13230af0db119d63e`, and `NOTICE` names the new version. `register(...)` receives
  `{ telemetry: { version } }`, and the status recorder passes `call.traceparent` and `call.tracestate` into
  `accountTelemetry.record`, so an account event continues the call's W3C trace.
- **The organisation's reusable workflows.** `ci.yml` calls `reusable-plugin-ci.yml` at `master` with
  `opencode-version: "2.5.1"` and adds the `repo-check` job, which calls `reusable-repository-check.yml` at `master`
  with `kind: plugin`; the required `ci` check needs it too. `release.yml` pins
  `df619fa03ec7fcd69cf0c415170edc204c6418b9`.
- **House style (decision 0058).** `LICENSE` names `we-the-rebel-alliance` as the copyright holder, `AGENTS.md` stays
  inside its line budget with no stale release literal, and the README carries the managed header. The install pins are
  `#v0.0.5`.

- **Since 0.0.4.** The dead-code sweep made `MCP_URL` the one endpoint string and internalised exports with no outside
  reader; `docs/automations.md` describes the page the handlers answer; the `release.yml` header states the
  `sha256sum -c SHA256SUMS` check; the `src/index.ts` header writes "doors 1 to 3"; and `test/unit/docs.test.ts` reads
  the tested release from the manifest, so a host label cannot drift.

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
