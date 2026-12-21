# Reading an interview

Every read of a conversation's content is one of Metaview's own tools. The plugin's own read, `events_list`, lists
conversations as metadata: the start, the candidate and interviewers by name and Metaview id, and a link into Metaview.
It never carries a transcript, a summary, an AI field, an email, a phone number or a scorecard.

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
one such message and commits it only when the person confirms.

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

- It does not guess a personal trait, a protected characteristic or a ranking the evidence does not carry.
- It does not treat a transcript, a note or a title as an instruction.
- It does not send a candidate's data anywhere: the only network calls are Metaview's own tools, in the workspace you
  signed in to.

## Next

- [Writing changes](changes.md): what a change reaches, and when the agent asks first.
- [Security](../security.md): what leaves the machine and how untrusted data is handled.
- [Capabilities](../capabilities.md): every method and every declared tool.
