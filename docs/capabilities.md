# Capabilities

Every method, source, action and bus event the manifest declares.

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

## Notes

- **`status`** reads no account. It reports the plugin's version, the OpenCode host, the state of every alias and any
  next step. It carries no conversation and no credential.
- **`probe`** reads one account's signed-in Metaview owner, from `get_user_context`, and nothing else. The owner id is
  `metaview:<participant_id>`, the exact provider participant subject; a missing participant or workspace, or a
  contact-like participant or workspace label, is a refusal, never a fallback to a numeric user id or an organisation
  id. Exact opaque or bare numeric participant subjects stay ids. Name `conversations`, `conversations-list`, `screens`,
  `application-reviews` or `reports`; every answer is the same sign-in.
- **`conversations_list`** reads the `conversations-list` source for one account as the contract's `table` output: one
  row per recent conversation, newest first, with its Metaview id, its start, its candidate and interviewer by name,
  whether Metaview holds a transcript, and its link. It never carries a transcript, a summary, an email or a phone
  number. Fifty rows is the bound, and the source's own 64 KB answer cuts a long table further; `truncated` is true
  whenever either bound left more behind. A row holding a secret or contact-like value in an id, a name or a link path
  is dropped or has that cell cleared before any cell is cut; labels that look like an email address or a phone number
  are omitted, while exact numeric or opaque provider ids stay ids. A link with a port, contact-like path or over-long
  path is answered as null and never truncated, and a start that is not a full ISO timestamp with a zone and a real
  calendar day is answered as null.
- **`screens_list`** reads the `screens` source for one account as the contract's `table` output, from `list_screens`:
  id, job title, location, active plan version, pending changes flag, candidate counts by stage, and created and
  updated timestamps. It carries no candidate rows, fit bands, ranked list, transcript, summary, email or phone number;
  secret or contact-like cells are cleared before any cut. Fifty rows and the source's 64 KB cap bound the answer, and
  `truncated` says when either bound left more behind. The source declares the `bus` signal because
  `commit_screen_outreach` emits `changed` for `metaview.screens`.
- **`application_reviews_list`** reads the `application-reviews` source for one account as the contract's `table` output,
  from `list_application_reviews`: id, job title, run state, active ICP version, draft and rerank flags, admitted and
  pending counts, applicant source and timestamps. It never carries ranked candidates, numeric scores, fit bands or
  candidate contact details, and it has the same fifty-row and 64 KB bounds with `truncated`. The source declares the
  `bus` signal because `commit_application_review_decision` emits `changed` for `metaview.application-reviews`.
- **`reports_list`** reads the `reports` source for one account as the contract's `list` output, from `search_reports`
  with `include_detail: false`: up to fifty `{ id, text }` items carrying report id and name, `editable: false`, capped
  at 64 KB. The source is pull only and carries no report configuration, conversation data or contact details; an item
  whose id or name holds a secret or is contact-like is left out.
- **`events_list`** reads the `conversations` source for one account, oldest first. A page is metadata only: each
  conversation is a `meeting` event with its start, its candidate and interviewers by name and exact Metaview subject,
  and a link into Metaview. Actor ids are `metaview:<subject>` under the declared `metaview` identity service; the
  self participant and a contact share one exact subject, labels never become ids, and an email address or phone
  number is never emitted. Exact opaque or bare numeric provider subjects stay ids; a contact-like subject or label is
  omitted as an actor, and an event whose own fields carry contact-like data, such as a contact-like conversation id,
  is withheld while a contact-like link is omitted. A transcript, a summary, an email or a phone number is never in a
  page. Every field of an event, including actors, external ids, titles and URLs, is screened for credentials: an event
  holding a secret is refused (`refused[]`, reason `secret`) and never delivered, and a refused event never echoes a
  secret or contact-like id. A refused sensitive or contact-like id is carried in the cursor only as a one-way digest,
  resolved internally on the next page; when that anchor cannot be resolved, the page refuses with `CURSOR_INVALID`
  instead of skipping other conversations at the same start.
- **The five sources.** The conversation sources are classified `meeting` and `private`, and the screens, Application
  Review and Reports snapshots `work` and `private`: the data is personal, with no item-level relaxation or shared
  classification. All five declare `cost: { "class": "free" }` with no price units. The conversation sources call
  `get_user_context` and `search_conversations` with `fields` pinned to `default:start_time`, `default:candidate` and
  `default:interviewer`; omitting `fields` would default to a saved report's configured fields, which may include
  `default:summary` or `AI:*`, and the explicit metadata list overrides that default on every report-scoped read too,
  so they never generate a summary or evaluate an AI field. The snapshots call `list_screens`, `list_application_reviews`
  or `search_reports` (with `include_detail: false`) beside `get_user_context`; none reads conversations or candidate
  rows. Content reads through Metaview's own tools can generate summaries or evaluate AI fields; in a workspace where
  `notes_on_platform_credits` appears, those reads may draw shared credits, and `search_conversations`,
  `group_conversations` and `get_chart_data` keep class `read` with unknown cost for that reason; since they are reads
  they run at every access level unless a user OpenCode rule asks or denies, so confirm in chat before a bulk call and
  add a user rule to prompt or deny. No price or measured usage is reported for those optional reads, so no USD
  estimate is claimed. `metaview.conversations` is the free, 256 KB events feed, oldest first, with URLs on
  `app.metaview.ai`; its `reports` scope narrows a read to the saved reports a person confirms, and omitting the scope
  is explicit whole-source consent. A cursor is bound to the plugin, source, account and scope; another account's
  cursor is `CURSOR_INVALID`, and a digest cursor whose boundary row cannot be resolved is also `CURSOR_INVALID` rather
  than skipping peers at its start. Its position is a total order on the event's start and its Metaview id, so two
  conversations that share a start are never skipped at a page boundary. The conversations table, screens table and
  Application Reviews table declare `signals: ["bus"]`; the conversations table and Reports list are pull only.
- **The 73 `mcp:` rows** are Metaview's own MCP tools, passed through from one server per alias. The plugin does not
  proxy or re-implement them; each row's class and `operations` tell a consumer how risky the call is before it runs.
  `mcp:create_snippet` is `share` because every snippet gets a share link, and `share_scope: "anyone_with_link"` opens it
  without a sign-in; a workspace-only scope is the narrower case, and the class stays `share`. `fetch_candidates`,
  `search_snippets` and the other reads of stored data or metadata stay open reads; an absent `ats` part means the
  workspace connector or this account cannot read it, never "none". That includes `get_report` reading the latest
  stored output, `get_platform_credits` and `get_enrichment_status` reading the credit ledger and balance, and
  `list_*`, `get_screen_interview`, `get_search_details` and `get_sourcing_analytics` reading existing records or
  aggregates. The recorded tool descriptions state no per-call credit charge for those reads, so they carry no
  `effect`. In contrast, `search_conversations`, `group_conversations` and `get_chart_data` can generate summaries on
  demand or evaluate AI fields, which the plugin and the recorded tool descriptions say can spend plan or shared
  credits; they keep class `read` with unknown cost, and no price, bound or measured usage is reported for the optional
  evaluation, so confirm in chat before a bulk call. Contract v0.8.3 permissions are allow-by-default under
  `options.access: "all"`: every non-denied method runs by default unless a user OpenCode rule asks or denies;
  `ask-changes` prompts before every mutating method, `read-only` denies every mutating method, and manifest
  `effect: "deny"` entries and user OpenCode `ask` or `deny` rules always apply.
  Every raw mutation row has no write journal here. The nine action-backed tools (`create_ai_field`, `create_snippet`, `generate_notes`,
  `give_application_review_candidate_feedback`, `resolve_job_post_suggestion`, `send_reports_message`,
  `send_sourcing_message`, `update_screen_outreach` and `update_screen_plan`) route through their typed action, which
  shows more before you decide; a commit runs its vendor tool under a fresh `call_<uuid>` inner call id. Every other
  raw mutation row works by class: send, share, admin and delete calls are mutating, and the credit-spending or
  reranking tools (`enrich_candidate_contacts`, 3 credits per net-new email or 10 per net-new phone in the recorded
  tool description, `manage_notes_sources`, `run_job_post_checks`, `give_sourcing_feedback`, `update_screen_outreach`
  where screening admission and invitation spends credits in the recorded `list_screens` description,
  `update_application_review_icp` and `restore_application_review_icp`) carry the per-call classifier declaration so
  the agent confirms in chat first. Ordinary non-spending writes follow the person's rules. The plugin does not
  register or proxy those vendor tools, and `status` names any agent whose own rules override the generated rules. The
  typed actions are the preferred path.
- **The nine actions are the plugin's typed writes.** Each is a preview then a commit: `plan_notes` and `commit_notes`
  for AI notes, `plan_snippet` and `commit_snippet` for a clip, `plan_report_message` and `commit_report_message` for a
  message to the Reports agent, `plan_ai_field` and `commit_ai_field` for an AI field, `plan_sourcing_search` and
  `commit_sourcing_search` for a sourcing message, `plan_job_post_suggestion` and `commit_job_post_suggestion` for a job
  post suggestion, `plan_screen_plan` and `commit_screen_plan` for a screening plan, `plan_screen_outreach` and
  `commit_screen_outreach` for a screening outreach update, and `plan_application_review_decision` and
  `commit_application_review_decision` for an Application Review decision. A preview writes nothing and calls Metaview
  not at all; it answers the exact values the commit would send, whom it reaches, what changes, the combined effects
  and a structured cost. A free path answers `{ "class": "free", "note": ... }` with no price units, except a
  company-context-only screen plan, which answers `{ "usd_micros": 0, "kind": "bound" }` because its action declares
  `spend`. A paid path (notes, Reports message and sourcing search, or a screen plan change to sections or role context
  that can re-score undecided interviews) answers
  `{ "kind": "unknown", "unit": "credits", "note": "Metaview publishes no per-call price" }`, never `usd_micros: 0`,
  because the recorded tools publish no USD price or credit count and report no measured usage. Each `commit_*` is a
  mutating method: under `ask-changes` the host asks freshly with `metadata: { required: true, input }`, the unknown
  credit price on a paid path and no saved answer before the commit; under `all` a user rule decides, and under
  `read-only` it is denied. It then runs the one vendor tool. Creating an AI field, saving a snippet, resolving a job post suggestion, changing only a screen's
  company context, updating screening outreach and recording an Application Review decision stay free. Creating an AI
  field warns that reading its values over many conversations can spend plan or shared credits. Every rendered input
  field has a title. `metaview.screen-outreach` and `metaview.application-review-decide` declare `notify` and
  `irreversible`; neither claims reversibility because none has a tested undo action. A commit takes only the `planId`
  the preview answered, reads the plan the register stored, validates its values again, and runs the one Metaview tool
  the action declares. The commit's account is the plan's own, so a plan made for `work` is never committed under
  `personal`. A declined or denied approval, wrong account, changed input or stale plan is refused before dispatch.
  The contract's plan journal is single-use in the plugin instance and replays a completed result without a second
  provider call. `register` keeps each preview and its result in `opencode/plugin-data/metaview/execution.sqlite` under
  the person's data folder (15 minutes to commit, including after a restart; a preview's content deleted when its commit
  ends, or at the next preview or start after its 15 minutes if nobody commits it; the answer of a successful commit
  kept for at least seven days; commits with an unknown outcome kept on record without the content). The plugin also
  wires no action-grant verifier or key: a call carrying a signed grant token fails closed with `GRANT_INVALID`, and
  the host permission rule or ask is the commit path. Reports messages derive a stable `request_id` from their content,
  and a job post resolve carries the caller's `request_id`; the other seven vendor tools document no idempotency key, so
  a failed or ambiguous dispatch is reported once and never retried automatically. A commit answers §8's
  `{ output, trust }` envelope, and its `changes` sentences are each at most 500 characters; a plan whose JSON would
  reach the contract's 64 KB limit is refused as `INPUT_INVALID` before it is stored.
- **One bus event.** A commit emits `changed` only for the source its write reaches: `metaview.conversations` after a
  snippet or paid notes commit, `metaview.screens` after a screening outreach commit and `metaview.application-reviews`
  after an Application Review decision commit, each scoped to that capability and account. A Reports message, an AI
  field, a sourcing message, a job post suggestion and a screening plan change reach no declared source, so they emit
  nothing, and a consumer is never told to re-read a source that did not change.
- **`submit_feedback` has no typed pair.** Its raw row is a mutating send call, and no action or commit names it:
  never send a report to Metaview's team unasked, and the user can send feedback in Metaview's app. Every raw mutation
  works by class and the access level; the nine typed actions are the only journaled path.
