# Writing changes

Metaview's own MCP tools make every change. The plugin writes nothing of its own and keeps no plan: a change is one of
Metaview's tools, declared in the manifest with its class so access can decide it.

Load the `metaview-write` skill before any change. It names whom a call reaches, what to do when the person declines, and
when the agent asks in chat first.

## What a change reaches

| Class | Tools | What it does |
|---|---|---|
| `read` | 43 | reads conversations, transcripts, notes, candidates, reports, sourcing, screening, job posts, fields and templates |
| `write` | 14 | creates or updates a report, a note, a template, an AI field, a job-post check or an application review, and enriches candidate contacts |
| `send` | 7 | adds a candidate to a sequence or posts them to the ATS, sends a sourcing or job-post message, submits feedback, or changes screening outreach |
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
