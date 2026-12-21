# Capabilities

Every method, source, action and bus event the manifest declares.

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

## Notes

- **`status`** reads no account. It reports the plugin's version, the OpenCode host, the state of every alias and any
  next step. It carries no conversation and no credential.
- **`probe`** reads one account's signed-in Metaview owner, from `get_user_context`, and nothing else. Name
  `conversations` or `conversations-list`; either answer is the same sign-in.
- **`conversations_list`** reads the `conversations-list` source for one account as the contract's `table` output: one
  row per recent conversation, newest first, with its Metaview id, its start, its candidate and interviewer by name,
  whether Metaview holds a transcript, and its link. It never carries a transcript, a summary, an email or a phone
  number. Fifty rows is the bound, and the source's own 64 KB answer cuts a long table further; `truncated` is true
  whenever either bound left more behind. A row holding a secret in an id, a name or a link path is dropped before any
  cell is cut, a link with a port or an over-long path is answered as null and never truncated, and a start that is not
  a full ISO timestamp with a zone and a real calendar day is answered as null.
- **`events_list`** reads the `conversations` source for one account, oldest first. A page is metadata only: each
  conversation is a `meeting` event with its start, its candidate and interviewers by name and Metaview id, and a link
  into Metaview. A transcript, a summary, an email or a phone number is never in a page.
- **The source** is `metaview.conversations`: private, free, 256 KB per answer, with URLs on `app.metaview.ai`. Its
  `reports` scope narrows a read to the saved reports a person confirms. A cursor is bound to the plugin, source,
  account and scope; another account's cursor is `CURSOR_INVALID`. Its position is a total order on the event's start
  and its Metaview id, so two conversations that share a start are never skipped at a page boundary.
- **The 73 `mcp:` rows** are Metaview's own MCP tools, passed through from one server per alias. The plugin does not
  proxy or re-implement them; each row's class and `operations` tell a consumer how risky the call is before it runs.
  `mcp:create_snippet` is `share` because every snippet gets a share link, and `share_scope: "anyone_with_link"` opens it
  without a sign-in; a workspace-only scope is the narrower case, and the class stays `share`.
- **The seven actions are the plugin's typed writes.** Each is a preview then a commit: `plan_notes` and
  `commit_notes` for AI notes, `plan_snippet` and `commit_snippet` for a clip, `plan_report_message` and
  `commit_report_message` for a message to the Reports agent, `plan_ai_field` and `commit_ai_field` for an AI field,
  `plan_sourcing_search` and `commit_sourcing_search` for a sourcing message, `plan_job_post_suggestion` and
  `commit_job_post_suggestion` for a job post suggestion, and `plan_screen_plan` and `commit_screen_plan` for a
  screening plan. A preview writes nothing and calls Metaview not at all; it answers the exact values the commit would
  send, whom it reaches, what changes and the cost. A commit takes only the `planId` the preview answered, reads the
  plan the register stored, validates its values again, and runs the one Metaview tool the action declares. The
  commit's account is the plan's own, so a plan made for `work` is never committed under `personal`. A commit answers
  §8's `{ output, trust }` envelope, and its `changes` sentences are each at most 500 characters; a plan whose JSON
  would reach the contract's 64 KB limit is refused as `INPUT_INVALID` before it is stored.
- **One bus event.** A commit emits `changed` only for the source its write reaches: `metaview.conversations` after
  notes and a snippet. A Reports message, an AI field, a sourcing message, a job post suggestion and a screening plan
  change neither declared source, so they emit nothing, and a consumer is never told to re-read a source that did not
  change.
- **`submit_feedback` stays the vendor's own tool.** It is the one method narrowed to `effect: "ask"`, and no action
  or commit names it: a plugin method never sends a report to Metaview's team unasked.
