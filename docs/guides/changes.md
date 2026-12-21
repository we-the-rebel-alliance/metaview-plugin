# Writing changes

A change is one of Metaview's own MCP tools, declared in the manifest with its class so access can decide it. The
plugin adds seven typed writes on top, each a preview then a commit. A preview writes nothing and calls Metaview not at
all: it answers the exact values the commit would send, whom the change reaches, what changes and the cost. A commit
takes only the `planId` the preview answered and runs the one Metaview tool its action declares.

| Action | Preview | Commit | Changes |
|---|---|---|---|
| `metaview.notes` | `plan_notes` | `commit_notes` | new AI notes for one conversation, keeping the old ones as a version |
| `metaview.snippet` | `plan_snippet` | `commit_snippet` | one clip of one conversation, with its share scope |
| `metaview.report-message` | `plan_report_message` | `commit_report_message` | one message to the Reports agent, new or a refinement |
| `metaview.ai-field` | `plan_ai_field` | `commit_ai_field` | one AI field and the instruction it runs |
| `metaview.sourcing-search` | `plan_sourcing_search` | `commit_sourcing_search` | a brief to the sourcing agent, new or a refinement |
| `metaview.job-post-suggestion` | `plan_job_post_suggestion` | `commit_job_post_suggestion` | one suggestion accepted or rejected on a job post |
| `metaview.screen-plan` | `plan_screen_plan` | `commit_screen_plan` | one screening interview plan, or its context |

The other writes stay the vendor tool's own, with its own permission action. Prefer an action when one covers the
change: its preview is the sentence a person reads before they say yes.

Load the `metaview-write` skill before any change. It names whom a call reaches, what to do when the person declines, and
when the agent asks in chat first.

## What a change reaches

A commit emits `changed` only for the source its write reaches: `metaview.conversations` after notes and a snippet. A
Reports message, an AI field, a sourcing message, a job post suggestion and a screening plan change neither declared
source, so they emit nothing.

| Class | Tools | What it does |
|---|---|---|
| `read` | 46 | reads conversations, transcripts, notes, candidates, reports, sourcing, referrals, screening, job posts, fields and templates |
| `write` | 13 | creates or updates a note, a template, an AI field, a job-post check or an application review, and enriches candidate contacts |
| `send` | 10 | adds a candidate to a sequence or posts them to the ATS, sends a sourcing, job-post or Reports message, requests referrals, starts a referral search, submits feedback, or changes screening outreach |
| `delete` | 3 | deletes a note template, a sequence or a piece of sourcing knowledge |
| `share` | 1 | creates a snippet, which gets a share link |

Every change reaches the shared workspace. A colleague may see it as soon as Metaview answers, and every call uses the
workspace's own limits and permissions.

## Access levels

`options.access` is the ceiling for the plugin's own reads and for Metaview's tools:

| Level | Reads | Changes |
|---|---|---|
| `all` (default) | run | run (`submit_feedback` asks first) |
| `ask-changes` | run | ask first |
| `read-only` | run | are off |

`ask-changes` asks in OpenCode's own permission prompt, which every client can answer. `read-only` is a hard ceiling: a
write, send, delete or share is refused, and no tool can raise the level.

## What to ask before

An agent asks first before a delete, because a delete cannot be undone, and before a share, because a snippet's link can
open without a sign-in. A send reaches a candidate or a colleague, so the skill has the agent write one sentence on whom
the call reaches before it runs. A create or an update the person asked for runs without a second question at `all`.

Candidates are people. The skill records a verdict only as the person stated it, for the candidates they named, and
never infers one from a fit band, a score or an AI field.

## Permission rules

Every method has an action, `metaview.<method>`, on a resource `<alias>:<operation>`; a rule for `work` never reaches
`personal`'s tools. Metaview's tools are permitted per alias as `metaview_<tool>` for the first account and
`metaview-<alias>_<tool>` for the others. The generated rules are inserted after each agent's base allow, and `status`
names any agent that lacks them.

A person's own rule still wins for one action, and a deny is final:

```json
{
  "permissions": [
    { "action": "metaview.events_list", "resource": "*", "effect": "deny" },
    { "action": "metaview-work_create_snippet", "resource": "*", "effect": "ask" }
  ]
}
```

## Skills

The plugin ships three skills, and OpenCode loads them when the plugin starts:

- `metaview` says when to use the plugin, how to find a conversation, a candidate or a report, how to pick an account and
  what the workspace allows.
- `metaview-candidate-brief` says what to read for interview prep, a debrief or a comparison, and how to write it up
  without making the hiring decision.
- `metaview-write` says what a change reaches, whom it can reach and when to ask before a delete, a share or a send.

## Next

- [Reading an interview](interviews.md): the reads behind a brief.
- [Capabilities](../capabilities.md): every method and every declared tool.
- [Errors](../reference/errors.md): what a refusal says and what to do next.
