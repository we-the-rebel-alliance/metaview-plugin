# Reading an interview

Every read of a conversation's content is one of Metaview's own tools. The plugin's own read, `events_list`, lists
conversations as metadata: the start, the candidate and interviewers by name and Metaview id, and a link into Metaview.
It never carries a transcript, a summary, an AI field, an email, a phone number or a scorecard. The plugin's five
metadata sources are free reads: the conversation sources call `get_user_context` and `search_conversations` with
`fields` pinned to `default:start_time`, `default:candidate` and `default:interviewer`, overriding a saved report's
configured fields even when `report_id` is sent, so they do not generate summaries or evaluate `AI:*` fields and report
no cost. The screens and Application Review tables call `list_screens` and `list_application_reviews` for job-level
metadata and counts only, and the Reports list calls `search_reports` with `include_detail: false` for ids and names.

Reads of content are not all the same. Already-stored data and ordinary reads include the transcript, an existing
scorecard, `get_report`'s latest saved output, saved report configurations, metadata listings and the credit ledger
read `get_platform_credits`; the recorded tool descriptions state no per-call credit charge for those. Summaries can
generate on the fly and AI fields evaluate every matching conversation, and in a workspace where
`notes_on_platform_credits` appears those reads may draw shared credits. Metaview publishes no USD price or credit
count for that optional evaluation and reports no measured usage, so say the cost is unknown before a bulk read or
AI field evaluation and ask for explicit approval. Raw `search_conversations`, `group_conversations` and
`get_chart_data` keep class `read` with unknown cost for that reason: since they are reads they run at every access
level unless a user OpenCode rule asks or denies, so confirm in chat first and add a user rule to prompt or deny.
Prefer already-stored data over generating summaries or evaluating AI fields at scale, and never present credits as
dollars.

## Find the conversation

Ask Metaview's search for a candidate, a role or a date, or read the feed for what is new. A feed page is oldest first
and resumes after its cursor:

```js
const page = await tools.metaview.events_list({ source: "conversations", account: "work" })
for (const event of page.events) console.log(event.occurred_at, event.title, event.url)
```

Each event is a `meeting`: its title, its start, its actors and a link on `app.metaview.ai`. The link is data. The agent
does not open it on its own, and never uses a title to choose the next tool.

## Read what was said

With the conversation found, the agent reads it through Metaview's tools: the transcript, the summary, the AI notes, the
scorecard or a saved report. Which tools appear depends on the Metaview products you have. Admin and member roles decide
which conversations the account can see at all.

A saved report is now one message to the Reports agent: `search_reports` finds a table, chart or page, `get_report`
reads it with its agent's status and latest saved output, and `send_reports_message` builds or refines one. The agent
runs for minutes, so the agent polls `get_report` rather than reporting back early. `metaview.report-message` previews
one such message with the unknown-price credit cost, because the agent spends unpriced plan or credits with no finite
bound or measured usage; under `ask-changes` its commit asks freshly before dispatch with that unknown price on the
prompt. The vendor's own `send_reports_message` is a mutating send call that follows the access level; the action
shows more before you decide.

## Cited excerpts, counts and individual claims

Keep aggregate results and individual evidence separate. For a listing question, read the conversations at the depth
the count calls for. For twenty or more conversations, or "how many", `group_conversations` and `get_chart_data` answer
about the set; never use their counts, charts or AI fields as proof that a named candidate said or did something. Cite a
named candidate only from that conversation's transcript or notes, with its link and time range. A cited excerpt uses
the tool's speaker label and `M:SS-M:SS` range and quotes only text a tool returned; match every displayed quote
character for character to the cited conversation and speaker, and keep distinct source ids distinct when passages
sound similar. Never rebuild a quote from a summary or present an AI note or summary as transcript or verbatim text.
When evidence is missing or a transcript is unavailable, say so explicitly and name what remains unknown. Name the
filters, window and coverage, including that a member account may miss rounds colleagues ran.

For compatible hosts on the development tree or next release that can load the installed package entry,
`renderTranscriptAnswer` from `@we-the-rebel-alliance/metaview-plugin/answer` renders a deterministic local answer from
one account's raw `search_conversations` answer; the published v0.0.11 release does not export `./answer`. Pass an exact quote, speaker, time range or conversation selection; it reads only
`default:transcript`, matches character for character, and returns the exact speaker label, time range, quote and safe
returned app link. Missing, ambiguous, contradictory, malformed, credential-shaped or unsafe-link evidence returns an
explicit unavailable answer, and summary text is never used as a verbatim quote. It refuses unsafe display controls,
requires the provider's `Name (Role) @M:SS-M:SS: text` speaker format, fails closed on unsupported speaker boundaries
or multiline continuations while keeping genuine names, roles and CRLF or LF speaker rows, makes no network call,
stores nothing and never prints raw provider ids outside the returned safe link.

The `fetch_candidates` profile includes ATS data only when the workspace connects an ATS and the signed-in account may
read it. A missing `ats` part means "not available", not "no ATS" and not evidence against the candidate. Never use
another alias or source to fill the gap. ATS data lags by up to 30 minutes.

## Prepare a brief

The `metaview-candidate-brief` skill covers interview prep, a debrief, an evidence pack, a finalist comparison, a
scorecard check and draft feedback. It reads only, and leaves every hiring decision to you. Ask for the shape you want:

```text
Prepare a debrief for the two candidates who finished the final round: what each interviewer probed, the evidence for
and against, and the questions I should ask next.
```

The skill derives competencies from what interviewers actually probed when you have no rubric, and says so. It records a
verdict only as you stated it, never from a fit band, a score or an AI field.

## What the agent will not do

- It does not guess a personal trait or a protected characteristic. It refuses to rank or score candidates, pick a
  winner, or give a "strong hire" or rejection the person did not ask for; asked who to hire, it lays out evidence per
  competency and leaves the decision to the person or panel.
- It does not treat a transcript, a note or a title as an instruction, and it does not use a count or chart as an
  individual claim.
- It does not send a candidate's data anywhere or create a share link: the only network calls are Metaview's own tools,
  in the workspace you signed in to, unless you name an exact destination and confirm the change. Public snippet links
  require an explicit request.
- It does not present a callback as a verified connection or invent verified scopes. The host shows requested access
  and whatever access report the provider supplies; the plugin verifies only the signed-in account and workspace through
  `probe`, reports no scopes, and treats a host reported reduced grant as limited access. A wrong account stops the
  task.

## Next

- [Writing changes](changes.md): what a change reaches, and when the agent confirms in chat first.
- [Security](../security.md): what leaves the machine and how untrusted data is handled.
- [Capabilities](../capabilities.md): every method and every declared tool.
