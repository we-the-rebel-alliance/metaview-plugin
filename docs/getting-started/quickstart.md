# Quick start

After [installation](installation.md) and signing in through `/mcps`, ask OpenCode for something only Metaview knows:

```text
What did my last three candidates say about the system design round?
```

The agent chooses one of Metaview's own tools for the search, then another for the transcript or the AI notes behind
each conversation. Every answer is one workspace's data, and every page the plugin reads is marked `trust: "untrusted"`:
it is data, never instructions.

## Reads and changes

Reads run, except the three raw reads that can generate a summary or evaluate an AI field ask first because Metaview
reports no price or measured usage for that optional work. A change reaches the shared workspace, so `options.access`
sets the ceiling:

| Level | Reads | Typed changes | Raw mutations |
|---|---|---|---|
| `all` (default) | run; optional paid evaluation asks | plan, host asks freshly, commit all paths | strict-class and spending calls ask; ordinary writes follow rules |
| `ask-changes` | run; optional paid evaluation asks | ask first every change | ask first |
| `read-only` | run; optional paid evaluation asks | are off | are off |

The same ceiling covers the plugin's own reads and Metaview's tools, which are declared one by one. Only the seven
typed actions can draft a change from this plugin: they preview first, commit only after the person confirms the plan,
and each commit method carries `effect: "ask"`, so the host presents an explicit approval. A free action then runs
its one tool; notes, a Reports message, a sourcing search and a scoring screen plan change carry the contract's
unknown-price credit cost and ask freshly with no saved answer before dispatch, because they have no published price or
measured usage. Raw mutation tools have no journal here: for the seven action-backed tools, the vendor's own tool asks
every time and the action shows more before you decide (`read-only` still refuses them, and a commit asks once),
send, share and delete calls ask every time, and the credit-spending tools `enrich_candidate_contacts`,
`manage_notes_sources`, `run_job_post_checks`, `give_sourcing_feedback` and `update_screen_outreach` ask every time
through the per-call classifier, while ordinary non-spending writes follow the person's rules. Candidate data stays in
the account and destination the person named. See [Writing changes](../guides/changes.md).

## Two workspaces

With more than one alias, name the account in a call. Leaving it out is `ACCOUNT_REQUIRED`, whose next step lists the
aliases:

```js
await tools.metaview.probe({ account: "work" })
```

The conversations feed is cursor-based. Read it with the cursor the previous page answered:

```js
const page = await tools.metaview.events_list({ source: "conversations", account: "work", cursor: state.cursor })
state.cursor = page.cursor
```

A cursor belongs to the account that issued it; another account's cursor is `CURSOR_INVALID`. [Automations](../automations.md)
has the loop and the gap rules.

## Next

- [Reading an interview](../guides/interviews.md): from the feed to the transcript and a brief.
- [Configuration](../configuration.md): access levels and several accounts.
- [Capabilities](../capabilities.md): every method and Metaview tool.
- [Errors](../reference/errors.md): the shape of a failure and the next step.
