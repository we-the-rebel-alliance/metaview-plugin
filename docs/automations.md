# Automations

An events source is read on an OpenCode timer automation with a cursor in the automation's state. The manifest's
`cadence.suggestMinutes` is the suggested interval; the provider's own floor, when it states one, is the minimum.

<!-- generated:automations -->
| Source | Method | Provider floor | Suggested | Signals |
|---|---|---|---|---|
| `metaview.conversations` | `tools.metaview.events_list` | none | 15 min | `bus` |
<!-- /generated:automations -->

## The recipe

1. Read `tools.metaview.events_list` with the account and the cursor saved by the previous run. Pass the source's
   `scope` (`{ "reports": ["<id>"] }`) when the person confirmed only some saved reports.
2. Apply the page's events, then save the `cursor` it answers in the automation's state.
3. Read `refused` when it is present: the contract refused those items, and they never carry provider text.
4. Read again on the suggested cadence. `more: true` means another page is ready now, not that the source is done.

```ts
// The automation's state holds one cursor per account and source.
const page = await tools.metaview.events_list({
  source: "conversations",
  account: "work",
  cursor: state.cursor,
})
state.cursor = page.cursor
```

A cursor is bound to its plugin, source, account and scope. Do not share one between accounts: the plugin refuses it
with `CURSOR_INVALID`. The cursor resumes after the `(start, conversation id)` pair it holds, so two conversations that
share a start are listed one after the other, never skipped. When a digest cursor cannot resolve its boundary row, the
read is refused with `CURSOR_INVALID` rather than skipping peers at that start; read again without the cursor and
accept a fresh window.

The page is metadata only and free: its provider calls are `get_user_context` and `search_conversations` with `fields`
pinned to `default:start_time`, `default:candidate` and `default:interviewer`. That overrides a saved report's
configured fields even when the scope sends `report_id`, so a scheduled read triggers no summary generation or `AI:*`
field evaluation. To read a
transcript or a summary, the automation uses Metaview's own tools through the agent; the source never carries
conversation content. Those content reads can draw plan or shared credits where `notes_on_platform_credits` appears,
and the raw tools that can evaluate AI fields or generate summaries keep class `read` with unknown cost: they run
under every access level unless a user OpenCode rule asks or denies, so do not put them in an automation that may run
without approval and ask in chat before a bulk call. Paid typed writes show an unknown credit price on the preview and
on any `ask-changes` prompt.
