# Security

## What leaves the machine

The plugin makes no network call of its own. Every Metaview read and write is Metaview's own MCP tool, executed by
OpenCode against the server a person signed in to. What leaves the machine is what those tools send to Metaview, and
nothing else.

## Credentials

Metaview's MCP server holds the credentials. OpenCode adds one MCP server per alias and keys OAuth per server, so the
plugin never sees a token, a refresh token or a password. The plugin stores no credential and prints none.

## Scopes and sign-in

The plugin requests no OpenCode scope of its own. Metaview's MCP OAuth scopes are the provider's; each sign-in is one
alias, and the workspace's role decides which conversations, ATS records and other data an account can read. The host
owns the flow and shows the access it requests before sign-in and whatever access report the provider supplies. The
plugin receives no OAuth scope list and does not verify granted scopes: `probe` confirms only the signed-in owner and
workspace from `get_user_context` and reports no scopes. A callback is pending, not verified; unknown scope names stay
unknown, and a host reported reduced grant is limited access rather than plugin verified scope coverage. The
production presentation sidecar is neutral and names no deployment brand. The plugin never shows its own sign-in page or
asks for a credential.

## Interview data is personal

The conversation sources are classified `meeting` and `private`; the screening screens, Application Review and Reports
snapshots are classified `work` and `private`. Candidate names, interviewer names, conversation links and even
conversation metadata are personal data; mixed or unknown content stays personal with no item-level relaxation. The
plugin's metadata sources never carry transcripts, summaries, AI notes, scorecards, emails, phone numbers, ranked
candidate lists, fit bands or ATS data. The conversation sources pin `fields` to `default:start_time`,
`default:candidate` and `default:interviewer`, so they trigger no summary generation or AI field evaluation, even when
scoped to a saved report. The screens and Application Review tables carry only job-level metadata, counts and
timestamps, and the Reports list carries only id and name from `search_reports` with `include_detail: false`.
Email addresses and formatted or plus-prefixed phone numbers are contact-like: they are never emitted as names, actor
ids, conversation ids or links, and a bare 10 to 15 digit label is treated as a phone number. Exact opaque or bare
numeric provider subjects remain ids. An event whose own fields carry contact-like data is withheld; a table row with
a contact-like id is dropped, and contact-like or secret name, title, location or link cells are cleared before any
cut; a list item whose id or name is contact-like or holds a secret is left out.
Transcripts and other content read through Metaview's tools are personal too: never copy them to another destination or
create a public share link unless the person names the destination and confirms the change. A snippet defaults to
signed-in workspace members only; `anyone_with_link` is public and requires an explicit request.

## Aggregation and individual claims

Aggregate tools such as `group_conversations` and `get_chart_data` answer about a set of conversations. They are not
evidence of what one named candidate said or did, and they never become a ranking. Cite an individual only from that
conversation's transcript or notes, with its link and time range, and match every displayed quote character for
character to the cited conversation and speaker. A summary or AI note is never presented as verbatim transcript text,
and missing evidence stays explicitly unavailable rather than reconstructed. For compatible hosts on the development tree or next release, the
package `./answer` entry `renderTranscriptAnswer` formats cited excerpts locally from one account's raw
`search_conversations` answer using only `default:transcript`; the published v0.0.11 release does not export `./answer`; it makes no network call, stores nothing, strips any
query or fragment from the returned link, omits raw provider ids outside that safe link and returns explicit
unavailable text for missing, ambiguous, contradictory, malformed, credential-shaped or unsafe evidence. It refuses
credential-shaped values without echoing them, rejects unsafe display controls and presentation overrides, requires the
provider's `Name (Role)` speaker format and fails closed on unsupported speaker boundaries or multiline continuations. ATS data is read only when the workspace connector and
this account's scope allow it; an absent `ats` part is "not available", never a negative fact about the candidate.

## Untrusted data

Every page is marked `trust: "untrusted"`. A conversation's title, candidate and interviewer names, and its link are
data: the plugin never follows them, never puts them in `status`, and never uses them to choose a tool or a recipient.
Every event field, including actors, external ids, titles and URLs, is screened for credentials: an item holding a
secret is refused (`refused[]`, reason `secret`) and never delivered, and a refused item never echoes a secret id. A
refused sensitive or contact-like id is kept only as a one-way digest in the cursor, never reversibly, so paging can
resume strictly after it without carrying the id. If that digest cursor anchor cannot be resolved, the next page is
refused as `CURSOR_INVALID` rather than skipping other conversations at the same start. Actor and owner ids use the
exact provider participant subject under the declared `metaview` identity service; a label is never used as an id, a
contact-like label is never emitted as a name, a contact-like subject is never emitted as an actor id, and a missing
participant or workspace is a refusal rather than a fabricated user or organisation identity. A table row holding a
secret or contact-like value in an id, a name or a link path is dropped before any cell is cut.

## Candidate data is personal data

The metadata sources are metadata only: a conversation's start, its candidate and interviewers by name and Metaview id,
and a link into Metaview; a screen's or Application Review's job title, state, counts and timestamps; or a report's id
and name. They never carry a transcript, a summary, an AI field, an email, a phone number, a scorecard, a ranked
candidate list or a fit band. Reading those is the agent's choice through Metaview's own tools, under that tool's
permission rule.

## Redaction

`status.nextStep` and every account reason go through the contract's `redactReason`: query values, bearer credentials,
JWTs and token-shaped words are replaced, and the line is cut to 160 characters. Status and logs never carry a URL query
string, a token or a credential.

## What reads and writes can cost

All five metadata sources declare `cost: { "class": "free" }` and no price units. The conversation sources call only
`get_user_context` and `search_conversations`, pinning `fields` to `default:start_time`, `default:candidate` and
`default:interviewer`. Omitting `fields` would make Metaview default to a saved report's configured fields, which may
include `default:summary` or `AI:*`; the explicit metadata list overrides that default on every report-scoped read too,
so the sources never generate a summary or evaluate an AI field. The screens table calls `get_user_context` and
`list_screens`; the Application Reviews table calls `get_user_context` and `list_application_reviews`; the Reports list
calls `get_user_context` and `search_reports` with `include_detail: false`. Reads of transcripts, summaries or AI fields
through Metaview's own tools are different: the recorded `search_conversations`, `group_conversations` and
`get_chart_data` descriptions say summaries generate on demand and AI fields evaluate matching conversations, and the
`get_user_context` description says a workspace with `notes_on_platform_credits` unlocks conversations on shared
credits. Those three raw reads keep class `read`: since they are reads they run at every access level unless a user
OpenCode rule asks or denies, so confirm in chat before a bulk call; their cost and measured usage are unknown and no
USD estimate is claimed. Passive reads of stored data, metadata or aggregates (`get_report`, `get_screen_interview`,
`list_*`, `get_platform_credits`, `get_enrichment_status`, `fetch_candidates`, `search_snippets`) carry no effect
declaration; the recorded tool descriptions state no per-call credit charge for them. `get_platform_credits` reads the
actual charge ledger and `get_enrichment_status` reads the enrichment balance; credits are never converted to dollars.

Contract v0.8.3 permissions are allow-by-default under `options.access: "all"`: every non-denied method runs by default
unless a user OpenCode rule asks or denies, `ask-changes` prompts before every mutating method, `read-only` denies
every mutating method, and manifest `effect: "deny"` entries and user OpenCode `ask` or `deny` rules always apply.
Credit-spending raw mutation routes carry their class and effect declarations (and the per-call classifier):
`enrich_candidate_contacts` documents 3 credits per net-new email or 10 per net-new phone, `list_screens` documents
that screening admission and invitation spends credits, `update_screen_outreach` is a mutating send call, and
`manage_notes_sources`, `run_job_post_checks`, `give_sourcing_feedback`, `update_application_review_icp` and
`restore_application_review_icp` also carry the classifier declaration. Under `all` a user ask rule can require
confirmation for them; under `ask-changes` they prompt like every mutating call, and under `read-only` they are
denied.

## Confirmation and effects

Only the nine previewed write actions are drafted by this plugin: notes, a snippet, a Reports message, an AI field, a
sourcing search, a job post suggestion, a screening plan, a screening outreach update and an Application Review
decision. Every action declares combined effects: notify when it reaches someone, spend when it costs money,
irreversible when it cannot be undone, and never a reversibility claim without a tested undo action. A preview writes
nothing. Free paths carry `{ "class": "free", "note": ... }`, except a company-context-only screen plan, which carries
`{ "usd_micros": 0, "kind": "bound" }` because its action declares `spend`. Paid paths (notes, a Reports message, a
sourcing search and a screen plan change to sections or role context that can re-score undecided interviews) carry
`{ "kind": "unknown", "unit": "credits", "note": "Metaview publishes no per-call price" }`, never `usd_micros: 0`,
because Metaview publishes no USD price or credit count for them and reports no measured usage. Creating an AI field,
saving a snippet, resolving a job post suggestion, changing only a screen's company context, updating a screening
outreach and recording an Application Review decision stay free; creating an AI field warns that reading its values
over many conversations can spend plan or shared credits. Each `commit_*` method is mutating: under `ask-changes` the
host asks freshly with `metadata: { required: true, input }`, the unknown credit price on a paid path and no saved
answer before the commit; under `all` a user OpenCode rule decides, and under `read-only` it is denied. Free and paid
commits alike run their one declared tool after the gate allows them. The commit needs the single-use plan the contract register stored, and a
declined or denied approval, stale plan, wrong account or wrong method stops before dispatch. The plugin wires no
production action-grant verifier and ships no grant key: it claims no production signed grant, no host can supply a
verifier through this plugin, and any call carrying a grant token fails closed with `GRANT_INVALID`. Commits use the
host permission rule or ask path here. A failed or ambiguous free dispatch is reported once and is never retried
automatically; the contract register keeps the plan journal single-use in this plugin instance and replays a completed
result without a second provider call. A refused paid plan is not replayed as a provider call. `register` stores each
preview and its result in `opencode/plugin-data/metaview/execution.sqlite` under the person's data folder
(`$XDG_DATA_HOME`, otherwise `~/.local/share`), readable only by that person's account. It holds the whole preview, with
message text and names and whatever the question shortens, and no sign-in token or key. A plan can be committed for 15
minutes, including after a restart; a preview's content is deleted when its commit ends, or at the next preview or start
after its 15 minutes if nobody commits it; its ids and times and the answer of a successful commit stay for at least
seven days, and a commit with an unknown outcome stays on record without the content, so nothing is sent twice.
Idempotency keys go only to vendor tools that document one: Reports messages derive a stable `request_id` from their
content, and a job post resolve carries the caller's `request_id`.

Raw Metaview mutation tools still have no plan journal or duplicate-dispatch protection here. The nine action-backed
tools (`create_ai_field`, `create_snippet`, `generate_notes`, `give_application_review_candidate_feedback`,
`resolve_job_post_suggestion`, `send_reports_message`, `send_sourcing_message`, `update_screen_outreach` and
`update_screen_plan`) route through their typed action, which shows more before you decide, and each commit runs its
vendor tool under a fresh `call_<uuid>` inner call id. Every other raw mutation works by class: send, share, admin and
delete calls are mutating, and `enrich_candidate_contacts`, `manage_notes_sources`, `run_job_post_checks`,
`give_sourcing_feedback`, `update_application_review_icp` and `restore_application_review_icp` carry the per-call
classifier declaration so the agent confirms in chat first. Under `all` every non-denied tool follows the person's
rules, under `ask-changes` every mutating tool prompts, and under `read-only` every non-read call is denied; manifest
`effect: "deny"` entries and explicit user OpenCode `ask` or `deny` rules always apply. The plugin does not register
or proxy those vendor tools, and `status` names any agent whose own rules override the generated rules. Prefer the
typed action over the vendor's own tool; `submit_feedback` has no typed action and is a mutating send call. A person's
own rule still wins for one tool. The plugin never widens the level and never works around a rule that asks or denies.

## Reporting

Report a vulnerability through GitHub's private vulnerability reporting on this repository. Do not open a public issue
with a credential, a token or a candidate's data in it.
