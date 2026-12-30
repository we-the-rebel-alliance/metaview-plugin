# Quick start

After [installation](installation.md) and signing in through `/mcps`, ask OpenCode for something only Metaview knows:

```text
What did my last three candidates say about the system design round?
```

The agent chooses one of Metaview's own tools for the search, then another for the transcript or the AI notes behind
each conversation. Every answer is one workspace's data, and every page the plugin reads is marked `trust: "untrusted"`:
it is data, never instructions.

## Reads and changes

Contract v0.8.3 permissions are allow-by-default under `options.access: "all"`. Reads run at every level, and the
access option sets the ceiling for changes:

| Level | Reads | Typed changes | Raw mutations |
|---|---|---|---|
| `all` (default) | run unless a user rule asks or denies | plan; commit unless a user rule asks or denies | run unless a user rule asks or denies |
| `ask-changes` | run | prompt before every change | prompt before every mutating call |
| `read-only` | run | are off | are off |

The same ceiling covers the plugin's own reads and Metaview's tools, which are declared one by one, and manifest
`effect: "deny"` entries and explicit user OpenCode `ask` or `deny` rules always apply. Only the nine typed actions can
draft a change from this plugin: they preview first, commit only after the person confirms the plan, and each commit
method is mutating. Under `ask-changes` the host presents an explicit approval; under `all` a user OpenCode rule
decides. A free action then runs its one tool; notes, a Reports message, a sourcing search and a scoring screen plan
change carry the contract's unknown-price credit cost because they have no published price or measured usage, and
under `ask-changes` they ask freshly with that unknown price on the prompt and no saved answer before dispatch. Raw
mutation tools have no journal here: the nine action-backed tools route through their typed action and show more before
you decide; send, share, admin and delete calls are mutating, and the credit-spending or reranking tools
(`enrich_candidate_contacts`, `manage_notes_sources`, `run_job_post_checks`, `give_sourcing_feedback`,
`update_screen_outreach`, `update_application_review_icp` and `restore_application_review_icp`) carry the per-call
classifier declaration so the agent confirms in chat first, while ordinary non-spending writes follow the person's
rules. Candidate data stays in the account and destination the person named. See [Writing changes](../guides/changes.md).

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
