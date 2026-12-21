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
own on top of Metaview's tools: the conversations a collector follows as a cursor-based feed, a table of the latest
conversations, the signed-in person a probe reports, the status of every account, and seven writes that preview a change
before a person confirms it.

## What it does

- Find and read interviews, transcripts, summaries, AI notes, candidates, scorecards, reports, sourcing, screening,
  sequences and job posts through Metaview's 73 MCP tools.
- Follow new conversations as a cursor-based feed, a page of metadata per read, or read the latest as a table.
- Change Metaview through seven typed writes that show exactly what they send before they send it.
- Read the signed-in person and workspace with `probe`, and every account's state with `status`.
- Prepare a candidate brief, a debrief or a finalist comparison with the `metaview-candidate-brief` skill, leaving
  every hiring decision to the person.
- Change Metaview through its own tools, with one access ceiling over every read and change.
- Keep several Metaview workspaces apart, one alias per workspace, each with its own sign-in.

## Contract

- **For:** anyone who works with Metaview interviews in OpenCode: find and read interviews, transcripts, AI notes,
  candidates, scorecards, reports, sourcing, screening, sequences and job posts through Metaview's 73 tools; follow
  new conversations as a metadata feed or a table; read the signed-in person and workspace; change Metaview through
  seven previewed writes; and keep several workspaces apart with one sign-in each.
- **Not for:** the contract between a plugin and its host, which `plugin-contract` holds; OpenCode's engine, sign-in
  and MCP client, which OpenCode holds; or the Metaview product itself, its recording, transcription and interview
  experience, which Metaview holds. This repository is Metaview's tools and three metadata reads for an OpenCode
  session alone, not an MCP server or a client library for other software to import.
- **Publishes:** a GitHub Release for each `v<version>` tag with the packed plugin tarball (manifest capabilities
  version 1, on plugin-contract v0), its conformance report (plugin-contract v0) and `SHA256SUMS`; nothing to npm.
- **Consumes:** `@we-the-rebel-alliance/plugin-contract` v0.0.0-beta, pinned in `package-lock.json` at commit
  `06404083bb6a9f201e05c95410afefcbee0ca570`; OpenCode's `@opencode/plugin` 2.6.4 host API, pinned exactly in
  `devDependencies`, with hosts from 2.5.1 to below 2.7.0 accepted and 2.6.4 tested; and Metaview's MCP server at
  `https://mcp.metaview.ai/mcp`, the vendor's live service, which carries no version pin.
- **Run by:** the OpenCode hosts that install it: a person's OpenCode from the release tag, and an app's host from
  its curated plugin pin. `deploy` does not run it.

### Connection display

Hosts can load `./package.json` and `./presentation.v1.json` from the installed package without starting the plugin.
Use `./icon.svg`, `./icon-128.png` or `./icon-256.png` for the plugin. Supply your own product name, logo and theme through
[the presentation API](https://github.com/we-the-rebel-alliance/plugin-contract/blob/v0.0.0-beta/docs/reference/presentation.md).
The host chooses an available account method and verifies the selected account after approval.

## Highlights

- **Metaview's own tools, unchanged.** Every one of the 73 tools is declared and classified: 46 read, 13 write, ten
  send, three delete and one share.
- **Metadata only.** A page or a table row carries a conversation's start, its candidate and interviewers by name and
  Metaview id, and a link into Metaview; never a transcript, a summary, an email, a phone number or a scorecard.
- **Preview, then commit.** Each typed write answers the exact values it would send, whom it reaches and what changes,
  and writes only when a person confirms the plan it answered.
- **A cursor that never skips.** Its position is the pair of the conversation's start and its Metaview id, and a page
  resumes strictly after that pair, so two conversations that share a start are never skipped at a page boundary.
- **One account per alias.** `metaview` for the default, `metaview-<alias>` for the others, each signed in with
  `/connect`.
- **One ceiling for everything.** `all`, `ask-changes` or `read-only` covers the plugin's reads, its typed writes and
  Metaview's tools.
- **No runtime dependencies.** The built entry is committed, so the install needs no build step.
- **Provider text is data.** Every answer is marked `trust: "untrusted"`, and a conversation title never chooses the next
  tool.
- **Three skills, loaded at start.** `metaview` for reads, `metaview-candidate-brief` for interview prep and
  `metaview-write` before a change.

## 30-second start

OpenCode `>=2.5.1 <2.7.0`, tested on 2.6.4 only, and a Metaview workspace with MCP integration turned on by an admin.

```sh
# install the plugin
opencode plugin add github:we-the-rebel-alliance/metaview-plugin#v0.0.8
opencode reload

# open OpenCode, run /connect and choose metaview, then ask:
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
| `probe` | read | optional | `get_user_context` |
| `events_list` | read | optional | `get_user_context`, `search_conversations` |
| `conversations_list` | read | optional | `get_user_context`, `search_conversations` |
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
| `mcp:update_application_review_rules` | write | none | `update_application_review_rules` |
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

| Source | Kind | Reads or output | Method | Cost |
|---|---|---|---|---|
| `metaview.conversations` | events | `meeting` | `events_list` | free |
| `metaview.conversations.list` | snapshot | `table` | `conversations_list` | free |

### Actions

| Action | Effect | Preview | Commit |
|---|---|---|---|
| `metaview.notes` | spend | `plan_notes` | `commit_notes` |
| `metaview.snippet` | notify | `plan_snippet` | `commit_snippet` |
| `metaview.report-message` | spend | `plan_report_message` | `commit_report_message` |
| `metaview.ai-field` | notify | `plan_ai_field` | `commit_ai_field` |
| `metaview.sourcing-search` | spend | `plan_sourcing_search` | `commit_sourcing_search` |
| `metaview.job-post-suggestion` | notify | `plan_job_post_suggestion` | `commit_job_post_suggestion` |
| `metaview.screen-plan` | notify | `plan_screen_plan` | `commit_screen_plan` |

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
| `SCHEMA_VIOLATION` | an answer does not keep the contract's shape |
| `PERMISSION_DENIED` | the person's grant does not cover the call, or the person declined the change |
| `PLAN_INVALID` | the plan is missing, or belongs to another method |
| `PLAN_USED` | the plan is already in flight or failed after starting |
| `GRANT_INVALID` | the action grant did not verify, or was already spent |
| `HOST_UNTESTED` | OpenCode is outside the plugin's tested range |
| `OPTIONS_INVALID` | the plugin's options do not match their schema |
| `UNAVAILABLE` | the provider could not be reached |
<!-- /generated:errors -->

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
pins the release tag, `github:we-the-rebel-alliance/metaview-plugin#v0.0.8`; a later release pins its own tag.

## Licence

MIT. See [LICENSE](LICENSE).

Unofficial; not affiliated with Metaview.
