# Writing changes

A change in this plugin is one of nine typed writes, each a preview then a commit. A preview writes nothing and calls
Metaview not at all: it answers the exact values the commit would send, whom the change reaches, what changes and a
structured cost. A commit takes only the `planId` the preview answered, validates its values again, passes the host
permission gate, and then runs the one Metaview tool the action declares.

Metaview's raw MCP mutation tools still have no execution journal or duplicate protection here. The nine action-backed
tools (`create_ai_field`, `create_snippet`, `generate_notes`, `give_application_review_candidate_feedback`,
`resolve_job_post_suggestion`, `send_reports_message`, `send_sourcing_message`, `update_screen_outreach` and
`update_screen_plan`) route through their typed action, which shows more before you decide, and a commit runs its
vendor tool under a fresh `call_<uuid>` inner call id. Every other raw mutation works by class: send, share, admin and
delete calls are mutating, and the credit-spending or reranking tools (`enrich_candidate_contacts`, recorded at 3
credits per net-new email or 10 per net-new phone, `manage_notes_sources`, `run_job_post_checks`,
`give_sourcing_feedback`, `update_screen_outreach` where screening admission spends credits,
`update_application_review_icp` and `restore_application_review_icp`) carry the per-call classifier declaration so the
agent confirms in chat first; ordinary non-spending writes follow the person's rules. Contract v0.8.3 permissions are
allow-by-default under `options.access: "all"`: every non-denied method runs by default unless a user OpenCode rule
asks or denies; `ask-changes` prompts before every mutating method, `read-only` denies every mutating method, and
manifest `effect: "deny"` entries and user OpenCode `ask` or `deny` rules always apply. The plugin does not register
or proxy those vendor tools, and `status` names any agent whose own rules override the generated rules. Each typed
commit method is mutating: under `ask-changes` the host asks freshly with `metadata: { required: true, input }`, the
unknown credit price on a paid path and no saved answer before dispatch and then runs the one declared tool; under
`all` a user rule decides; under `read-only` it is denied. Prefer the typed action over the vendor's own tool (the
action shows more before you decide), and never work around a refusal: for a change outside the typed actions, state
what it does and whom it reaches, get explicit confirmation, then make one call. `submit_feedback` has no typed action
and is a mutating send call.

| Action | Preview | Commit | Changes |
|---|---|---|---|
| `metaview.notes` | `plan_notes` | `commit_notes` | new AI notes for one conversation; previews an unknown credit price |
| `metaview.snippet` | `plan_snippet` | `commit_snippet` | one clip of one conversation, with its share scope |
| `metaview.report-message` | `plan_report_message` | `commit_report_message` | one message to the Reports agent; previews an unknown credit price |
| `metaview.ai-field` | `plan_ai_field` | `commit_ai_field` | one AI field and the instruction it runs |
| `metaview.sourcing-search` | `plan_sourcing_search` | `commit_sourcing_search` | a brief to the sourcing agent; previews an unknown credit price |
| `metaview.job-post-suggestion` | `plan_job_post_suggestion` | `commit_job_post_suggestion` | one suggestion accepted or rejected on a job post |
| `metaview.screen-plan` | `plan_screen_plan` | `commit_screen_plan` | one screening interview plan or its context; company context is free, scoring changes preview an unknown credit price |
| `metaview.screen-outreach` | `plan_screen_outreach` | `commit_screen_outreach` | one screening screen's invitation email, cc, bcc, deadline and opt-out settings; free, live at once and irreversible |
| `metaview.application-review-decide` | `plan_application_review_decision` | `commit_application_review_decision` | one user-stated REJECT or PROGRESS for explicit candidates in an Application Review; free, live and irreversible |

Effects are combined: `notes`, `report-message`, `sourcing-search` and `screen-plan` carry `notify` and `spend`, while
`snippet`, `ai-field` and `job-post-suggestion` carry `notify`, and `screen-outreach` and `application-review-decide`
carry `notify` and `irreversible`. None has a tested undo action, so none claims reversibility. The raw vendor rows
keep their classes for access decisions, but only these nine actions can dispatch a change: their preview is the
sentence a person reads before they confirm.

Paid paths disclose honestly. Notes, a Reports message, a sourcing search and a screen plan change to sections or role
context can spend Metaview plan or credits; the recorded tools state no USD price or credit count for them and report no
measured usage. Their previews carry `{ "kind": "unknown", "unit": "credits", "note": "Metaview publishes no per-call price" }`,
never `usd_micros: 0`, and under `ask-changes` their commits ask freshly with `metadata: { required: true, input }`, the
unknown credit price on the prompt and no saved answer, never retrying automatically. Free paths are a snippet, an AI
field, a job post suggestion, a screening outreach update and an Application Review decision, which answer
`{ "class": "free", "note": ... }`, and a company-context-only screen plan (which does not re-score interviews), which
answers `{ "usd_micros": 0, "kind": "bound" }` because `metaview.screen-plan` declares `spend`. Reading an AI field's
values over many conversations can later spend plan or shared credits, and raw `search_conversations`,
`group_conversations` and `get_chart_data` keep class `read` with unknown cost for that reason: since they are reads
they run at every access level unless a user OpenCode rule asks or denies, so confirm in chat first.

Load the `metaview-write` skill before any change. It names whom a call reaches, what each effect means, what to do when
the person declines, and when the agent asks in chat first. A preview plans and writes nothing; commit the exact
`planId` only after explicit confirmation. Each `commit_*` is mutating: under `ask-changes` the host asks freshly with
the unknown price on a paid path and no saved answer, under `all` a user rule decides, and under `read-only` the commit
is denied. A plan is single-use and belongs
to the account its preview named; the contract register replays a completed result without a second provider call.
`register` keeps each preview and its result in `opencode/plugin-data/metaview/execution.sqlite` in the person's data
folder (`$XDG_DATA_HOME` or `~/.local/share`): a plan can be committed for 15 minutes (including after a restart), a
preview's content is deleted when its commit ends, or at the next preview or start after its 15 minutes if nobody
commits it; its ids and times and the answer of a successful commit stay for at least seven days, and a commit with an
unknown outcome stays on record without the content, so nothing is sent twice. It also wires no action-grant verifier or
key, so a call carrying a signed grant token fails closed with `GRANT_INVALID`; the host permission rule or ask is the
commit path. A declined or denied approval, a wrong account, a stale plan or a changed input stops before any provider
call. Reports messages derive a stable `request_id` from their content and a job post resolve carries the caller's
`request_id`; the other seven vendor tools document no idempotency key, so a failed or ambiguous write is reported once
and never retried automatically; reconcile from Metaview before a new attempt.

## What a change reaches

Three declared sources carry the `bus` signal: `metaview.conversations`, `metaview.screens` and
`metaview.application-reviews`. A commit emits `changed` only for the source its write reaches, scoped to that
capability and the account: `metaview.conversations` after a snippet or notes commit, `metaview.screens` after a
screening outreach commit and `metaview.application-reviews` after an Application Review decision commit. A Reports
message, an AI field, a sourcing message, a job post suggestion and a screening plan change reach no declared source, so
they emit nothing. The conversations table and the Reports list are pull only.

| Class | Tools | What it does |
|---|---|---|
| `read` | 46 | reads conversations, transcripts, notes, candidates, reports, sourcing, referrals, screening, job posts, fields and templates |
| `write` | 12 | creates or updates a note, a template, an AI field, a job-post check or an application review ICP, and enriches candidate contacts |
| `admin` | 1 | replaces or clears the workspace-wide Application Review evaluation rules |
| `send` | 10 | adds a candidate to a sequence or posts them to the ATS, sends a sourcing, job-post or Reports message, requests referrals, starts a referral search, submits feedback, or changes screening outreach or an Application Review decision |
| `delete` | 3 | deletes a note template, a sequence or a piece of sourcing knowledge |
| `share` | 1 | creates a snippet, which gets a share link |

Every one of those 27 raw mutation rows works by class: the nine action-backed tools route through their typed action,
which shows more before you decide, other send, share, admin and delete calls are mutating, and the credit-spending or
reranking tools carry the per-call classifier declaration so the agent confirms in chat first; ordinary non-spending
writes follow the person's rules. Contract v0.8.3 permissions are allow-by-default under `options.access: "all"`: every
non-denied method runs by default unless a user OpenCode rule asks or denies; `ask-changes` prompts before every
mutating method, `read-only` denies every mutating method, and manifest `effect: "deny"` entries and user OpenCode
`ask` or `deny` rules always apply. A person's own rule can override a generated rule; `status` names such an unguarded
agent. Every dispatched change reaches the shared workspace. A colleague may see it as soon as Metaview answers, and
every call uses the workspace's own limits and permissions. A raw read that can generate a summary or evaluate an AI
field keeps class `read` with unknown cost, while metadata and already-stored reads stay open; confirm in chat before a
bulk evaluation.

## Access levels

`options.access` is the ceiling for the plugin's own reads and for Metaview's tools:

| Level | Reads | Typed changes | Raw mutations |
|---|---|---|---|
| `all` (default) | run unless a user rule asks or denies | plan; commit unless a user rule asks or denies | run unless a user rule asks or denies |
| `ask-changes` | run | prompt first | prompt first |
| `read-only` | run | denied | denied |

Contract v0.8.3 permissions are allow-by-default under `options.access: "all"`: every non-denied method runs by
default without a forced prompt, and the person adds OpenCode permission rules or sets `options.access` to
`ask-changes` or `read-only` when they want prompts or denials. Manifest `effect: "deny"` entries turn a method off at
every level, and user OpenCode `ask` or `deny` rules always apply. `ask-changes` prompts in OpenCode's own permission
prompt, which every client can answer. `read-only` is a hard ceiling for this plugin's own methods: a write, send,
delete or share handler is refused, and no tool can raise the level. The three raw reads with optional paid evaluation
(`search_conversations`, `group_conversations`, `get_chart_data`) keep class `read` with unknown cost, so they run at
every level unless a user OpenCode rule asks or denies; confirm in chat before a bulk call. Each typed `commit_*` is
mutating: under `ask-changes` the host asks freshly before dispatch with the unknown credit price on a paid path and no
saved answer, under `all` a user rule decides, and the commit then runs its one declared tool.

## What to ask before

Treat every destructive, sending, administrative, sharing, exporting or non-local change as confirmation-sensitive.
That includes a delete, a public or workspace share, an ATS post, candidate outreach, an Application Review decision, a
rejection or a feedback report. The agent writes what the call does, its effects and whom it reaches, then asks for
explicit confirmation before making it. A decline stops the change; the agent never finds another tool or alias to
reach the same effect. For a refused raw change the agent explains what the refusal says and points the person to
Metaview's app.

ATS reads such as `list_ats_jobs` and `list_ats_stages` are available when the workspace connects an ATS and the
account may read it; a missing connector, permission or job is "not available", never a guessed target. Posting a
candidate to the ATS is a mutating send call; state the candidate set and destination and get confirmation in chat
first. Application review reads, including
`list_application_review_rejection_options`, remain available, and an absent `ats` part is "not available"; use
`plan_application_review_decision` for a user-stated decision for explicit candidates, and raw decisions and ICP changes
work by class. Never infer a decision from a fit band or score.

Candidates are people. The skill records a verdict only as the person stated it, for the candidates they named, and
never infers one from a fit band, a score, an AI field or an aggregate. It refuses to rank candidates, pick a winner or
recommend a hire, and it never shares candidate data with another source or destination the person did not name and
confirm. A typed snippet defaults to signed-in workspace members; `shareScope: "anyone_with_link"` is public and only on
an explicit request. The vendor's own `create_snippet` is a mutating `share` call that follows the access level; the
action shows more before you decide, so prefer `plan_snippet` then `commit_snippet`.

## Permission rules

Every method has an action, `metaview.<method>`, on a resource `<alias>:<operation>`; a rule for `work` never reaches
`personal`'s tools. Metaview's tools are permitted per alias as `metaview_<tool>` for the first account and
`metaview-<alias>_<tool>` for the others. The generated allow-by-default rules are inserted after each agent's base
allow, and `status` names any agent that lacks them.

A person's own rule still wins for one action, and a later matching rule can override a generated rule; `status`
names any agent whose own rules override them:

```json
{
  "permissions": [
    { "action": "metaview.events_list", "resource": "*", "effect": "deny" },
    { "action": "metaview-work_update_screen_outreach", "resource": "*", "effect": "deny" }
  ]
}
```

## Skills

The plugin ships three skills, and OpenCode loads them when the plugin starts:

- `metaview` says when to use the plugin, how to find a conversation, a candidate or a report, how to pick an account,
  which reads are metadata or stored data and which can draw credits, and what the workspace allows.
- `metaview-candidate-brief` says what to read for interview prep, a debrief or a comparison, how to avoid unpriced
  content reads, and how to write it up without making the hiring decision.
- `metaview-write` says what a change reaches, whom it can reach, how paid writes show an unknown price and when to ask
  before a delete, a share or a send.

## Next

- [Reading an interview](interviews.md): the reads behind a brief.
- [Capabilities](../capabilities.md): every method and every declared tool.
- [Errors](../reference/errors.md): what a refusal says and what to do next.
