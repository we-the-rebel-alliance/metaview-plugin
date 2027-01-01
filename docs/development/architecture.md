# Architecture

## Layers

| Layer | Files | Does |
|---|---|---|
| Entry | `src/index.ts` | `Plugin.define({ id, setup })`, the host gate, the account wiring and one `register` call |
| Accounts | `src/accounts.ts` | one Metaview MCP server per alias, through the contract's `accounts` module |
| Manifest | `src/manifest.ts` | reads `package.json` `capabilities` and checks it with the contract's validator |
| Handlers | `src/handlers/` | one handler per plugin method: the input, the answer schema, the description and the work; `actions.ts` holds the nine preview and commit pairs; the 73 vendor tools have no handler |
| Provider | `src/provider/client.ts` | the Metaview MCP read operations (`get_user_context`, `search_conversations`, `list_screens`, `list_application_reviews`, `search_reports`), and the page, snapshot and probe normalisation |

The entry is deliberately thin. `register` from the contract wires doors 1 to 3 for the plugin's own methods: one agent
tool per plugin method in the `metaview` namespace, the same tools in Code Mode, one RPC registration under `metaview`,
the permission assertions on `<alias>:<operation>`, the access rules inserted into every agent and the bus writer
(one `changed` event, which a commit emits for the source its write reaches). The 73 `mcp:` rows are the vendor server's tools: the plugin declares
them for their class and per-alias rules, but registers neither a handler nor an agent tool for them. The nine
action-backed raw mutation rows (`create_ai_field`, `create_snippet`, `generate_notes`,
`give_application_review_candidate_feedback`, `resolve_job_post_suggestion`, `send_reports_message`,
`send_sourcing_message`, `update_screen_outreach`, `update_screen_plan`) route through their typed action, which shows
more before you decide, and a commit runs its vendor tool under a fresh `call_<uuid>` inner call id; every other raw
mutation row works by class, and `src/mcp-classify.ts` classifies the credit-spending and reranking tools
`enrich_candidate_contacts`, `manage_notes_sources`, `run_job_post_checks`, `give_sourcing_feedback`,
`update_screen_outreach`, `update_application_review_icp` and `restore_application_review_icp`. Contract v0.8.3
permissions are allow-by-default under `options.access: "all"`: every non-denied method runs by default unless a user
rule asks or denies, `ask-changes` prompts before every mutating method, `read-only` denies every mutating method, and
manifest `effect: "deny"` entries and user OpenCode `ask` or `deny` rules always apply. A person's own later rule can
override a generated rule, and `status` names any agent whose own rules override them; the plugin does not proxy the
vendor tools beyond that permission hook. The raw read rows that can generate summaries or evaluate AI fields
(`search_conversations`, `group_conversations`, `get_chart_data`) keep class `read` with unknown cost, so confirm in
chat before a bulk call; passive stored-data and metadata reads carry no effect declaration. The nine typed `commit_*`
methods are mutating; under `ask-changes` the host asks freshly with the unknown credit price on paid paths and no
saved answer, and each commit runs its one declared tool through the contract's single-use plan journal. Paid paths
preview the contract's unknown price
`{ kind: "unknown", unit: "credits", note: "Metaview publishes no per-call price" }` and never a zero-dollar
placeholder because the vendor reports no price or measured usage. `submit_feedback` has no typed pair and is a
mutating send call. This repository never calls `ctx.tool.transform`,
`ctx.rpc.register` or `ctx.permission.assert` itself; `src/skills.ts` is the one other registration, for the plugin's
skills.

## The call path

1. OpenCode loads `dist/index.js` through the package's `./server` export and calls `setup(ctx)`.
2. `assertHost` refuses only a host that lacks a required API; a release other than OpenCode 2.6.7 starts and reports
   untested status.
3. `src/accounts.ts` adds one MCP server per alias through `ctx.mcp.transform`, named `metaview` or
   `metaview-<alias>`, all at Metaview's one endpoint.
4. `register` checks the handler table against `capabilities.methods`, resolves the accounts from the options,
   generates the access rules into every agent, and registers the plugin's own methods and the single RPC id. A
   `plan_*` answer is stored and given a `planId`; a `commit_*` call takes only that id, and the register resolves the
   plan's own account from the plan it stored.
5. A call resolves the account, validates the input against the handler's schema, asserts the method's operations,
   runs the handler, checks the answer and maps a failure to the contract's error table.

## The provider

`src/provider/client.ts` is the only file that names Metaview's URL and the read operations a source uses. It does not
hold a token and does not call an HTTP API: it finds the account's MCP tool through `ctx.tool.list()` and executes it
through OpenCode's own executor, so the vendor tool's permission rule applies too. Beyond `get_user_context` and
`search_conversations`, it reads `list_screens`, `list_application_reviews` and `search_reports` into the screens,
Application Review and Reports snapshots, clearing or dropping secret and contact-like cells before any cut.

- `get_user_context` names the signed-in owner by the exact participant subject, `metaview:<participant_id>`, with the
  workspace's name as its label. There is no fallback to the numeric user id or the organisation id and no fabricated
  label: a missing participant or workspace is `UNAVAILABLE`.
- `search_conversations` lists the conversations in a window, filtered on `default:start_time` with a relative `after`
  and sorted oldest first. The source calls pin `fields` to `default:start_time`, `default:candidate` and
  `default:interviewer`, overriding a saved report's configured fields when `report_id` is sent; they therefore never
  generate summaries or evaluate `AI:*` fields, and the sources stay `cost: { "class": "free" }`. `default:start_time`, `default:candidate` and
  `default:interviewer` become the event's time and actors; actor ids are `metaview:<exact subject>`, preserving case
  and punctuation, with the signed-in self participant sharing the same id as a matching contact. A label is never an
  id fallback; an email address or phone number is never emitted as a name, actor id, conversation id or link, and an
  event whose own fields carry contact-like data is withheld while a contact-like link is omitted. Exact opaque and
  bare numeric provider subjects stay ids. A refused event never echoes a secret or contact-like id, and a refused
  sensitive or contact-like id enters the cursor only as a one-way digest; when that anchor cannot be resolved the
  page refuses with `CURSOR_INVALID` rather than skipping same-start peers. `app.metaview.ai` links are kept without a
  query, fragment or contact-like path; the text stays empty. Every event field, including actors, external ids, titles
  and URLs, is screened for credentials before delivery.

The page, cursor, probe answer and event hashes come from the contract's `events` and `cursor` modules. The consumer owns
the cursor; the plugin binds it to the plugin, source, account and scope and refuses one that another account presents.
The contract's plan journal persists each preview and its result in `opencode/plugin-data/metaview/execution.sqlite`
under the person's data folder (15 minutes to commit, including after a restart; a preview's content deleted when its
commit ends, or at the next preview or start after its 15 minutes if nobody commits it; the answer of a successful commit
kept for at least seven days; commits with an unknown outcome kept on record without the content).
The plugin wires no action-grant verifier, key or host-supplied verifier wiring. A call carrying a grant token fails
closed with `GRANT_INVALID`; the host permission rule or ask is the commit path.

## Recorded evidence

`test/fixtures/live-tools.json` holds 73 pass-through tool names. Of these, 67 come with input schemas and annotations
from the signed-in OpenCode 2.4.5 server capture on 2026-12-21; the six referral and Reports tools are an offline
signature-only supplement with no input schema or annotations. It is recorded evidence for names and schemas, not a
test matrix, and the supplement is not claimed as signed-in provenance; T1 runs on the exact 2.6.7 host.
`test/fixtures/provenance.json` records the 67-tool capture, its host and the six-tool supplement, and marks
`fixtures/conformance.json` as a generated synthetic double with `accounts.real: false`. The plugin targets
OpenCode 2.6.7, starts on other releases with untested status, and lists no tested binary until a stock run is recorded.

## OpenCode APIs

| API | Who calls it |
|---|---|
| `Plugin.define` | `src/index.ts` |
| `ctx.app.version` | `src/index.ts`, for the host gate and status |
| `ctx.mcp.transform` | `src/accounts.ts` |
| `ctx.agent.transform` | `register`'s access rules |
| `ctx.agent.list` | `register`'s `call.unguardedAgents()`, read by `status` |
| `ctx.mcp.list`, `ctx.tool.list`, a tool's `execute` | `src/provider/client.ts` |
| `ctx.tool.transform`, `ctx.rpc.register`, `ctx.permission.assert` | `register` only |

## State and caching

The plugin keeps no content cache and no credential. The consumer owns the cursor and stores it; the plugin binds the
cursor to the account and scope. `status` reads each alias's identity on demand and never reads a conversation.

## Build

`scripts/build.mjs` bundles `src/index.ts` into `dist/index.js` and the read-only `src/answer.ts` into `dist/answer.js`
with esbuild through `npm run bundle`. `@opencode/*` stays external, because OpenCode provides it; the contract modules
are bundled, so an install needs no build. The `./answer` entry is a pure local formatter for transcript fields already
returned to the same host; it has no network, storage or model call. `dist/` is generated and committed, and CI runs
`npm run bundle && git diff --exit-code dist/` so a stale bundle fails.
