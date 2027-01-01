# Metaview plugin for OpenCode

<!-- header:start -->
<!-- header:meta {"title":"Metaview","tagline_1":"Metaview recruiting in OpenCode.","tagline_2":"Interviews, transcripts, scorecards and sourcing.","strip":"plugin-contract \u00b7 MCP \u00b7 OpenMono docs","licence":"MIT","lang":"TypeScript","has_release":true} -->

<div align="center">

[![ci](https://github.com/we-the-rebel-alliance/metaview-plugin/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/we-the-rebel-alliance/metaview-plugin/actions/workflows/ci.yml)
[![docs](https://img.shields.io/badge/docs-mkdocs%20material-blue.svg)](https://we-the-rebel-alliance.github.io/metaview-plugin/)
[![release](https://img.shields.io/github/v/release/we-the-rebel-alliance/metaview-plugin?include_prereleases&label=release&logo=github)](https://github.com/we-the-rebel-alliance/metaview-plugin/releases)
[![licence](https://img.shields.io/badge/licence-MIT-yellow.svg)](LICENSE)
[![runtime](https://img.shields.io/badge/runtime-TypeScript-orange.svg)](#development)

</div>

```text
 __  __      _              _
|  \/  | ___| |_ __ ___   _(_) _____      __
| |\/| |/ _ \ __/ _` \ \ / / |/ _ \ \ /\ / /
| |  | |  __/ || (_| |\ V /| |  __/\ V  V /
|_|  |_|\___|\__\__,_| \_/ |_|\___| \_/\_/

   Metaview recruiting in OpenCode.
   Interviews, transcripts, scorecards and sourcing.
```

<div align="center">

**Metaview recruiting in OpenCode. Interviews, transcripts, scorecards and sourcing.**
plugin-contract · MCP · OpenMono docs

[Docs](https://we-the-rebel-alliance.github.io/metaview-plugin/) · [Quickstart](#30-second-start) · [Contract](docs/reference/contract.md) · [Development](#development) · [Security](https://github.com/we-the-rebel-alliance/metaview-plugin/security/policy)

</div>

<!-- header:end -->

Metaview is the recruiting interview product: interviews, transcripts, AI notes, candidates, screening, sourcing, job
posts and reports. This plugin connects OpenCode to Metaview through Metaview's own MCP server, so an agent can find
and read that work and change it within the access you allow. It is for recruiters, hiring managers and interviewers who
work in Metaview and OpenCode, and it serves several Metaview workspaces at once: one account alias per workspace, each
with its own sign-in.

OpenCode holds the credentials in its MCP servers; this plugin holds no token. It adds reads and typed writes of its
own on top of Metaview's tools: conversations followed as a cursor-based feed and a table, snapshot tables of screening
screens and Application Reviews, a list of saved Reports, the signed-in person a probe reports, the status of every
account, and nine writes that preview a change before a person confirms it.

## What it does

- Find and read interviews, transcripts, summaries, AI notes, candidates, scorecards, reports, sourcing, screening,
  sequences and job posts through Metaview's 73 MCP tools.
- Follow new conversations as a cursor-based feed, a page of metadata per read, or read the latest as a table. Read
  screening screens and Application Reviews as metadata tables, and saved Reports as a list snapshot.
- Draft Metaview changes through nine typed previews. All nine commit when confirmed; paid Metaview writes show an
  unknown-price credit cost because their price and measured usage are not reported.
- Read the signed-in person and workspace with `probe`, and every account's state with `status`.
- Prepare a candidate brief, a debrief or a finalist comparison with the `metaview-candidate-brief` skill, leaving
  every hiring decision to the person.
- Change Metaview through its own tools, with per-alias access rules generated into every agent.
- Keep several Metaview workspaces apart, one alias per workspace, each with its own sign-in.
- Render exact cited transcript excerpts locally for compatible hosts on the development tree and next release through
  the package `./answer` entry, with no network call and explicit unavailable answers for missing, ambiguous or unsafe
  evidence; the published v0.0.11 release does not export `./answer`.

## Contract

- **For:** anyone who works with Metaview interviews in OpenCode: find and read interviews, transcripts, AI notes,
  candidates, scorecards, reports, sourcing, screening, sequences and job posts through Metaview's 73 tools; follow
  new conversations as a metadata feed or a table, and read screening screens, Application Reviews and saved Reports as
  metadata snapshots; read the signed-in person and workspace; draft changes through nine previewed writes and commit
  them while keeping several workspaces apart with one sign-in each. Contract v0.8.3 permissions are allow-by-default
  under `options.access: "all"`: every non-denied method runs by default unless a user OpenCode rule asks or denies.
  `ask-changes` prompts before every mutating method, `read-only` denies every mutating method, and manifest
  `effect: "deny"` entries and user OpenCode `ask` or `deny` rules always apply. The nine action-backed raw tools route
  through their typed action, which shows more before you decide; every other raw mutation tool works by class, with
  admin, send, share and delete calls mutating and the credit-spending or reranking tools such as
  `enrich_candidate_contacts`, `manage_notes_sources`, `run_job_post_checks`, `give_sourcing_feedback`,
  `update_screen_outreach`, `update_application_review_icp` and `restore_application_review_icp` carrying the per-call
  classifier declaration so the agent confirms in chat first; the plugin does not proxy those vendor tools. Raw reads
  that can generate summaries or evaluate AI fields keep class `read` with unknown cost, so they stay open unless a
  user rule asks or denies; metadata-only source reads and passive reads of stored data stay uncharged reads. Paid
  Metaview writes have no published price or measured usage, so their previews carry the contract's unknown-price
  credit shape, and under `ask-changes` their commits ask freshly with `metadata: { required: true, input }`, no saved
  answer and the unknown credit price on the prompt; under `all` a user rule decides. Each typed commit is a mutating
  method and runs its one declared vendor tool; no action-grant verifier is wired, so a grant token fails closed with
  `GRANT_INVALID`.
- **Not for:** the contract between a plugin and its host, which `plugin-contract` holds; OpenCode's engine, sign-in
  and MCP client, which OpenCode holds; or the Metaview product itself, its recording, transcription and interview
  experience, which Metaview holds. This repository is Metaview's tools and its declared metadata sources for an OpenCode
  session alone, not an MCP server or a client library for other software to import; the `./answer` entry is a local
  deterministic formatter for transcript fields already returned to the same host, not a network or MCP client.
- **Publishes:** `v0.0.11` is a release for OpenCode 2.6.7. A release tag carries the packed plugin tarball
  (manifest `capabilities.version` 2, on plugin-contract v0.8.3), its conformance report and `SHA256SUMS`;
  nothing is published to npm.
- **Consumes:** `@we-the-rebel-alliance/plugin-contract` v0.8.3, pinned in `package.json` to
  `git+https://github.com/we-the-rebel-alliance/plugin-contract.git#v0.8.3` and in `package-lock.json` at commit
  `cccf84a31421717b335bde9f7d06bf86e5a863ec`; the OpenCode plugin API, targeting the beta release 2.6.7 with no binary
  yet listed as tested and other releases starting with untested status; and Metaview's MCP server at
  `https://mcp.metaview.ai/mcp`, the vendor's live service, which carries no version pin.
- **Run by:** the OpenCode hosts that install it: a person's OpenCode from the release tag, and an app's host from
  its curated plugin pin. `deploy` does not run it.

### Connection display

Hosts can load `./package.json` and `./presentation.v1.json` from the installed package without starting the plugin.
Use `./icon.svg`, `./icon-128.png` or `./icon-256.png` for the plugin. Supply your own product name, logo and theme through
[the presentation API](https://github.com/we-the-rebel-alliance/plugin-contract/blob/v0.8.3/docs/reference/presentation.md).
The host chooses an available account method and owns connection state; `probe` confirms the signed-in owner and
workspace from `get_user_context` and reports no OAuth scopes. The plugin declares no scope descriptions, so scope
names stay unknown rather than claimed verified.

### Cited transcript answers

The development tree and next release export a small read-only formatter at `./answer` for compatible hosts; the
published v0.0.11 release does not export `./answer`. Pass one account's raw `search_conversations` answer and an exact
quote, speaker, time range or conversation selection:

```js
import { renderTranscriptAnswer } from "@we-the-rebel-alliance/metaview-plugin/answer"

const answer = renderTranscriptAnswer({
  response: rawSearchConversationsAnswer,
  conversationId: 9001,
  quote: "I led the migration by writing the runbook first.",
})
if (answer.status === "available") console.log(answer.text)
```

It reads only `default:transcript`, matches the exact quote, speaker label, time range and conversation, renders the
exact speaker, range, quote and safe returned app link, and never prints raw provider ids outside that link. It makes
no network call or model call, stores nothing, never treats `default:summary` as transcript text, and returns an explicit
unavailable answer when evidence is missing, ambiguous, contradictory, malformed, credential-shaped or has an unsafe
returned link. It refuses credential-shaped speaker, quote or id values without echoing them, rejects unsafe display
controls and presentation overrides, requires the provider's `Name (Role) @M:SS-M:SS: text` speaker format and fails
closed on unsupported speaker boundaries or multiline continuations while keeping genuine names, roles and CRLF or LF
speaker rows.

## Highlights

- **Metaview's own tools, unchanged.** Every one of the 73 tools is declared and classified: 46 read, 12 write, one
  admin, ten send, three delete and one share. The nine action-backed tools (`create_ai_field`, `create_snippet`,
  `generate_notes`, `give_application_review_candidate_feedback`, `resolve_job_post_suggestion`, `send_reports_message`,
  `send_sourcing_message`, `update_screen_outreach` and `update_screen_plan`) route through their typed action, which
  shows more before you decide, and each commit runs its vendor tool under a fresh inner `call_<uuid>` id. Every other
  raw mutation works by class: admin, send, share and delete calls are mutating (including
  `update_application_review_rules` as `admin`), and the credit-spending or immediate reranking tools carry the
  per-call classifier declaration, including `enrich_candidate_contacts` (3 credits per net-new email or 10 per
  net-new phone in the recorded tool description), `manage_notes_sources`, `run_job_post_checks`,
  `give_sourcing_feedback`, `update_screen_outreach` (screening admission spends credits),
  `update_application_review_icp` and `restore_application_review_icp`; ordinary non-spending writes follow the
  person's rules. Contract v0.8.3 permissions are allow-by-default under `options.access: "all"`: every non-denied
  method runs by default unless a user OpenCode rule asks or denies; `ask-changes` prompts before every mutating
  method, `read-only` denies every mutating method, and manifest `effect: "deny"` entries and user OpenCode `ask` or
  `deny` rules always apply. The plugin does not proxy those vendor tools. The three raw read tools that can generate
  summaries or evaluate AI fields (`search_conversations`, `group_conversations`, `get_chart_data`) keep class `read`
  with unknown cost, so they stay open unless a user rule asks or denies and the agent confirms in chat before a bulk
  call; passive reads of stored data, metadata and the five metadata-only sources stay open. The nine typed `commit_*`
  methods are mutating and run their one declared vendor tool; no action-grant verifier is wired, so a call carrying a
  signed grant token fails closed with `GRANT_INVALID`.
- **Metadata only, and personal.** The conversation sources are classified `meeting` and `private`, and the screens,
  Application Reviews and Reports snapshots `work` and `private`: a page or a table row carries metadata such as a
  conversation's start, its candidate and interviewers by name and Metaview id and a link, or a screen's or review's
  job title, state, counts and timestamps, or a report's id and name; never a transcript, a summary, an email, a phone
  number, a scorecard, a ranked candidate list or a fit band. All five sources stay `cost: { "class": "free" }`. The
  conversation sources call `get_user_context` and `search_conversations` with `fields` pinned to `default:start_time`,
  `default:candidate` and `default:interviewer`; that explicit list overrides a saved report's configured fields when
  scoped by `report_id`, so they neither generate summaries nor evaluate `AI:*` fields. The new snapshots call
  `list_screens`, `list_application_reviews` and `search_reports` with `include_detail: false`, and clear or drop
  secret and contact-like cells. Reads of content through Metaview's own tools can generate summaries or evaluate AI
  fields, and in a workspace with `notes_on_platform_credits` those reads may draw shared credits; the raw tools that
  can do so keep class `read` with no quoted price or measured usage, so confirm in chat first. Email addresses and formatted or
  plus-prefixed phone numbers are withheld from names, actor ids, conversation ids and links, while exact numeric or
  opaque provider ids stay ids; a refused event or refused id never echoes one. Every event field, including actors,
  ids and links, is screened for credentials. The conversations feed, the screens table and the Application Reviews
  table declare the `bus` signal their commits emit; the conversations table and Reports list are pull only.
- **Preview, then commit, with paid prices disclosed.** Each typed write answers the exact values it would send,
  whom it reaches, what changes, its combined effects and its structured cost, and writes only when a person confirms
  the plan it answered. Each commit method is mutating: under `ask-changes` the host asks freshly with
  `metadata: { required: true, input }`, the unknown credit price on paid paths, and no saved answer; under `all` a user
  rule decides, and under `read-only` it is denied. Free non-`spend` previews carry `{ "class": "free" }`; a `companyContext`-only `plan_screen_plan` carries
  `{ "usd_micros": 0, "kind": "bound" }` because `metaview.screen-plan` declares `spend`; paid previews carry
  `{ "kind": "unknown", "unit": "credits", "note": "Metaview publishes no per-call price" }`, never `usd_micros: 0`,
  because Metaview publishes no USD price or credit count for them and reports no measured usage. Notes, a Reports
  message, a sourcing search and a screen plan change to sections or role context are paid; creating an AI field,
  saving a snippet, resolving a job post suggestion, changing only a screen's company context, updating screening
  outreach and recording an Application Review decision are free. The `register` keeps each preview and its result in
  `opencode/plugin-data/metaview/execution.sqlite`: 15 minutes to commit, including after a restart; a preview's content
  deleted when its commit ends, or at the next preview or start after its 15 minutes if nobody commits it; the answer of
  a successful commit kept for at least seven days. Credits are never converted to dollars, and no zero-dollar
  placeholder is used for a paid call.
- **What works on stock OpenCode.** The five metadata sources, `probe`, `status`, all nine `plan_*` previews and all
  nine `commit_*` paths work on stock OpenCode with the contract's allow-by-default rules, optional `ask-changes`
  prompts and plugin-local journal; each typed commit runs its vendor tool under a fresh inner `call_<uuid>` id, and
  every raw mutation follows its class and the access level.
- **A cursor that never skips.** Its position is the pair of the conversation's start and its Metaview id, and a page
  resumes strictly after that pair, so two conversations that share a start are never skipped at a page boundary. A
  digest cursor whose boundary row cannot be resolved is refused with `CURSOR_INVALID` rather than skipping peers at
  that start.
- **One account per alias.** `metaview` for the default, `metaview-<alias>` for the others, each signed in through
  `/mcps` (or `opencode mcp auth <server>`); the host shows requested access and any access report, while the plugin's `probe`
  confirms only the account identity and reports no OAuth scopes. In an app that has no `/mcps`, open its list of MCP
  servers in the settings and sign in there.
- **One ceiling for everything.** `all`, `ask-changes` or `read-only` covers the plugin's reads and its typed writes,
  and generated rules carry the same ceiling to Metaview's tools. Contract v0.8.3 is allow-by-default under
  `options.access: "all"`: every non-denied method runs by default unless a user OpenCode rule asks or denies;
  `ask-changes` prompts before every mutating method, `read-only` denies every mutating method, and manifest
  `effect: "deny"` entries and user OpenCode `ask` or `deny` rules always apply. Paid writes show an unknown price on
  the preview and on any permission prompt; the action shows more before you decide.
- **No runtime dependencies.** The built entry is committed, so the install needs no build step.
- **Provider text is data.** Every answer is marked `trust: "untrusted"`, and a conversation title never chooses the next
  tool.
- **Three skills, loaded at start.** `metaview` for reads, `metaview-candidate-brief` for interview prep and
  `metaview-write` before a change.

## 30-second start

The beta targets OpenCode 2.6.7 with no binary yet listed as tested; other releases start and report untested status. A Metaview workspace with MCP integration turned on by an admin is also needed.

```sh
# install the plugin
opencode plugin add github:we-the-rebel-alliance/metaview-plugin#v0.0.11
opencode reload

# open OpenCode, run /mcps and choose metaview (or: opencode mcp auth metaview), then ask:
# "What did my last three candidates say about the system design round?"
opencode
```

[Installation](docs/getting-started/installation.md) has the workspace settings, the several-workspace options and the
sign-in check. [Quick start](docs/getting-started/quickstart.md) reads a conversation and a page of the feed.

## Documentation

The site is at **https://we-the-rebel-alliance.github.io/metaview-plugin/**.

| Section | Pages |
|---|---|
| Getting started | [Installation](docs/getting-started/installation.md), [Quick start](docs/getting-started/quickstart.md) |
| Guides | [Reading an interview](docs/guides/interviews.md), [Writing changes](docs/guides/changes.md), [Troubleshooting](docs/guides/troubleshooting.md) |
| Reference | [Contract](docs/reference/contract.md), [Capabilities](docs/capabilities.md), [Configuration](docs/configuration.md), [Accounts](docs/accounts.md), [Automations](docs/automations.md), [Security](docs/security.md), [Errors](docs/reference/errors.md) |
| Development | [Architecture](docs/development/architecture.md), [Testing](docs/development/testing.md), [CI](docs/development/ci.md), [Release](docs/development/release.md) |

## Capabilities

<!-- generated:capabilities -->
### Methods

| Method | Class | Accounts | Operations |
|---|---|---|---|
| `status` | read | none | none |
| `accounts_list` | read | none | none |
| `accounts_add` | admin | none | none |
| `accounts_remove` | admin | none | none |
| `probe` | read | optional | `get_user_context` |
| `events_list` | read | optional | `get_user_context`, `search_conversations` |
| `conversations_list` | read | optional | `get_user_context`, `search_conversations` |
| `screens_list` | read | optional | `get_user_context`, `list_screens` |
| `application_reviews_list` | read | optional | `get_user_context`, `list_application_reviews` |
| `reports_list` | read | optional | `get_user_context`, `search_reports` |
| `plan_notes` | read | optional | `generate_notes` |
| `commit_notes` | write | none | `generate_notes` |
| `plan_snippet` | read | optional | `create_snippet` |
| `commit_snippet` | share | none | `create_snippet` |
| `plan_report_message` | read | optional | `send_reports_message` |
| `commit_report_message` | send | none | `send_reports_message` |
| `plan_ai_field` | read | optional | `create_ai_field` |
| `commit_ai_field` | write | none | `create_ai_field` |
| `plan_sourcing_search` | read | optional | `send_sourcing_message` |
| `commit_sourcing_search` | send | none | `send_sourcing_message` |
| `plan_job_post_suggestion` | read | optional | `resolve_job_post_suggestion` |
| `commit_job_post_suggestion` | write | none | `resolve_job_post_suggestion` |
| `plan_screen_plan` | read | optional | `update_screen_plan` |
| `commit_screen_plan` | send | none | `update_screen_plan` |
| `plan_screen_outreach` | read | optional | `update_screen_outreach` |
| `commit_screen_outreach` | send | none | `update_screen_outreach` |
| `plan_application_review_decision` | read | optional | `give_application_review_candidate_feedback` |
| `commit_application_review_decision` | send | none | `give_application_review_candidate_feedback` |
| `mcp:fetch_candidates` | read | none | `fetch_candidates` |
| `mcp:find_candidate_in_sequences` | read | none | `find_candidate_in_sequences` |
| `mcp:get_application_review_details` | read | none | `get_application_review_details` |
| `mcp:get_application_review_rules` | read | none | `get_application_review_rules` |
| `mcp:get_chart_data` | read | none | `get_chart_data` |
| `mcp:get_enrichment_status` | read | none | `get_enrichment_status` |
| `mcp:get_job_post` | read | none | `get_job_post` |
| `mcp:get_job_post_template` | read | none | `get_job_post_template` |
| `mcp:get_job_post_thread` | read | none | `get_job_post_thread` |
| `mcp:get_note_template` | read | none | `get_note_template` |
| `mcp:get_platform_credits` | read | none | `get_platform_credits` |
| `mcp:get_report` | read | none | `get_report` |
| `mcp:get_screen_details` | read | none | `get_screen_details` |
| `mcp:get_screen_interview` | read | none | `get_screen_interview` |
| `mcp:get_search_details` | read | none | `get_search_details` |
| `mcp:get_sourcing_analytics` | read | none | `get_sourcing_analytics` |
| `mcp:get_sourcing_messages` | read | none | `get_sourcing_messages` |
| `mcp:get_user_context` | read | none | `get_user_context` |
| `mcp:group_conversations` | read | none | `group_conversations` |
| `mcp:list_application_review_candidates` | read | none | `list_application_review_candidates` |
| `mcp:list_application_review_rejection_options` | read | none | `list_application_review_rejection_options` |
| `mcp:list_application_reviews` | read | none | `list_application_reviews` |
| `mcp:list_ats_jobs` | read | none | `list_ats_jobs` |
| `mcp:list_ats_stages` | read | none | `list_ats_stages` |
| `mcp:list_connectors` | read | none | `list_connectors` |
| `mcp:list_field_values` | read | none | `list_field_values` |
| `mcp:list_fields` | read | none | `list_fields` |
| `mcp:list_job_post_checks` | read | none | `list_job_post_checks` |
| `mcp:list_job_post_templates` | read | none | `list_job_post_templates` |
| `mcp:list_job_post_threads` | read | none | `list_job_post_threads` |
| `mcp:list_job_posts` | read | none | `list_job_posts` |
| `mcp:list_mailboxes` | read | none | `list_mailboxes` |
| `mcp:list_note_template_groups` | read | none | `list_note_template_groups` |
| `mcp:list_note_templates` | read | none | `list_note_templates` |
| `mcp:list_referral_candidates` | read | none | `list_referral_candidates` |
| `mcp:list_referral_searches` | read | none | `list_referral_searches` |
| `mcp:list_screen_candidates` | read | none | `list_screen_candidates` |
| `mcp:list_screens` | read | none | `list_screens` |
| `mcp:list_sequence_candidates` | read | none | `list_sequence_candidates` |
| `mcp:list_sequences` | read | none | `list_sequences` |
| `mcp:list_sourcing_candidates` | read | none | `list_sourcing_candidates` |
| `mcp:list_sourcing_knowledge` | read | none | `list_sourcing_knowledge` |
| `mcp:list_sourcing_searches` | read | none | `list_sourcing_searches` |
| `mcp:search_conversations` | read | none | `search_conversations` |
| `mcp:search_reports` | read | none | `search_reports` |
| `mcp:search_snippets` | read | none | `search_snippets` |
| `mcp:create_ai_field` | write | none | `create_ai_field` |
| `mcp:create_job_post_check` | write | none | `create_job_post_check` |
| `mcp:enrich_candidate_contacts` | write | none | `enrich_candidate_contacts` |
| `mcp:generate_notes` | write | none | `generate_notes` |
| `mcp:give_sourcing_feedback` | write | none | `give_sourcing_feedback` |
| `mcp:manage_notes_sources` | write | none | `manage_notes_sources` |
| `mcp:resolve_job_post_suggestion` | write | none | `resolve_job_post_suggestion` |
| `mcp:restore_application_review_icp` | write | none | `restore_application_review_icp` |
| `mcp:run_job_post_checks` | write | none | `run_job_post_checks` |
| `mcp:update_application_review_icp` | write | none | `update_application_review_icp` |
| `mcp:update_application_review_rules` | admin | none | `update_application_review_rules` |
| `mcp:update_screen_plan` | write | none | `update_screen_plan` |
| `mcp:upsert_job_post_template` | write | none | `upsert_job_post_template` |
| `mcp:give_application_review_candidate_feedback` | send | none | `give_application_review_candidate_feedback` |
| `mcp:manage_candidate_sequence` | send | none | `manage_candidate_sequence` |
| `mcp:post_sourcing_candidates_to_ats` | send | none | `post_sourcing_candidates_to_ats` |
| `mcp:request_referrals` | send | none | `request_referrals` |
| `mcp:send_job_post_message` | send | none | `send_job_post_message` |
| `mcp:send_reports_message` | send | none | `send_reports_message` |
| `mcp:send_sourcing_message` | send | none | `send_sourcing_message` |
| `mcp:start_referral_search` | send | none | `start_referral_search` |
| `mcp:submit_feedback` | send | none | `submit_feedback` |
| `mcp:update_screen_outreach` | send | none | `update_screen_outreach` |
| `mcp:create_snippet` | share | none | `create_snippet` |
| `mcp:manage_note_template` | delete | none | `manage_note_template` |
| `mcp:manage_sequence` | delete | none | `manage_sequence` |
| `mcp:manage_sourcing_knowledge` | delete | none | `manage_sourcing_knowledge` |

### Sources

| Source | Kind | Reads or output | Method | Category | Private | Operations | Cost |
|---|---|---|---|---|---|---|---|
| `metaview.conversations` | events | `meeting` | `events_list` | meeting | true | `get_user_context`, `search_conversations` | free |
| `metaview.conversations.list` | snapshot | `table` | `conversations_list` | meeting | true | `get_user_context`, `search_conversations` | free |
| `metaview.screens` | snapshot | `table` | `screens_list` | work | true | `get_user_context`, `list_screens` | free |
| `metaview.application-reviews` | snapshot | `table` | `application_reviews_list` | work | true | `get_user_context`, `list_application_reviews` | free |
| `metaview.reports` | snapshot | `list` | `reports_list` | work | true | `get_user_context`, `search_reports` | free |

### Actions

| Action | Effects | Preview | Commit |
|---|---|---|---|
| `metaview.notes` | notify, spend | `plan_notes` | `commit_notes` |
| `metaview.snippet` | notify | `plan_snippet` | `commit_snippet` |
| `metaview.report-message` | notify, spend | `plan_report_message` | `commit_report_message` |
| `metaview.ai-field` | notify | `plan_ai_field` | `commit_ai_field` |
| `metaview.sourcing-search` | notify, spend | `plan_sourcing_search` | `commit_sourcing_search` |
| `metaview.job-post-suggestion` | notify | `plan_job_post_suggestion` | `commit_job_post_suggestion` |
| `metaview.screen-plan` | notify, spend | `plan_screen_plan` | `commit_screen_plan` |
| `metaview.screen-outreach` | notify, irreversible | `plan_screen_outreach` | `commit_screen_outreach` |
| `metaview.application-review-decide` | notify, irreversible | `plan_application_review_decision` | `commit_application_review_decision` |

### Bus events

`rpc.metaview.changed`
<!-- /generated:capabilities -->

## Errors

<!-- generated:errors -->
| Code | Meaning |
|---|---|
| `NEEDS_SIGN_IN` | the account is not signed in |
| `SCOPE_MISSING` | the call needs a scope the person has not confirmed |
| `ACCOUNT_REQUIRED` | the plugin serves several accounts and the call names none |
| `ACCOUNT_UNKNOWN` | the call names an alias the plugin does not serve |
| `ACCOUNT_MISMATCH` | the item belongs to another account |
| `CURSOR_INVALID` | the cursor is malformed, or belongs to another source, account or scope |
| `CURSOR_EXPIRED` | the provider no longer keeps the history the cursor names |
| `RATE_LIMITED` | the provider asked the plugin to slow down |
| `BUDGET_EXCEEDED` | the read would cost more than the person allows |
| `SOURCE_DISABLED` | the person turned this source or action off |
| `TOO_LARGE` | the answer is larger than the source's maxBytes |
| `INPUT_INVALID` | the input does not match the method's schema |
| `SOURCE_UNKNOWN` | the plugin declares no such source |
| `NOT_FOUND` | the requested item does not exist |
| `SCHEMA_VIOLATION` | an answer does not keep the contract's shape |
| `PERMISSION_DENIED` | the person's grant does not cover the call, or the person declined the change |
| `PLAN_INVALID` | the plan is missing, or belongs to another method |
| `PLAN_USED` | the plan is already in flight or failed after starting |
| `GRANT_INVALID` | the action grant did not verify, or was already spent |
| `HOST_UNTESTED` | OpenCode is outside the plugin's tested range |
| `OPTIONS_INVALID` | the plugin's options do not match their schema |
| `UNAVAILABLE` | the provider could not be reached |
<!-- /generated:errors -->

These codes are the contract's own. This beta plugin wires no action-grant verifier or key: a call carrying a signed grant
token fails closed with `GRANT_INVALID`, and typed commits use the host permission ask path. Raw mutation denial comes
from the per-alias agent rules the plugin generates; a person's own later rule can override one, and `status` names an
unguarded agent.

## Development

Node 24, and Python 3 for the docs site.

```sh
npm ci --ignore-scripts
npm run check

python3 -m venv .cache/docs-venv
.cache/docs-venv/bin/pip install -r docs/requirements.txt
.cache/docs-venv/bin/mkdocs build --strict
```

`npm run check` runs the same code gate as CI: lint, typecheck, the bundle, the tests, `plugin-kit check` and
`plugin-kit docs --check`. The reusable plugin CI's `plugin / docs` check builds this site with `mkdocs build --strict`,
and the required `ci` check needs `brand`, `docs`, `plugin` and `repo-check` and fails unless every check it reports
succeeded, so a site that does not build cannot merge, and neither can one that names a product brand or falls short of
the organisation's repository standard. `.cache` is outside the tree `plugin-kit check` scans, and Git ignores it.
[CONTRIBUTING.md](CONTRIBUTING.md) has the pull request rules, the manifest-first order for a new capability and the
release steps.

## Release

Releases are tags, not npm packages. A release is prepared in one pull request, `chore(release): prepare vX.Y.Z`, with
the version in `package.json` and `package-lock.json` and the `CHANGELOG.md` section. The owner pushes the tag after
`master`'s CI passed; the release workflow calls the organisation's reusable plugin release, which checks that the tag
is on `master` and names the version, packs the tarball with the conformance report and bare-name `SHA256SUMS`, and
creates a non-draft GitHub Release. It does not run the gate: the tag goes on a commit whose `ci` passed. A consumer
pins the release tag, `github:we-the-rebel-alliance/metaview-plugin#v0.0.11`; a later release pins its own tag.

## Licence

MIT. See [LICENSE](LICENSE).

Unofficial; not affiliated with Metaview.
