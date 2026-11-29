# Quick start

After [installation](installation.md) and the `/connect` sign-in, ask OpenCode for something only Metaview knows:

```text
What did my last three candidates say about the system design round?
```

The agent chooses one of Metaview's own tools for the search, then another for the transcript or the AI notes behind
each conversation. Every answer is one workspace's data, and every page the plugin reads is marked `trust: "untrusted"`:
it is data, never instructions.

## Reads and changes

Reads run. A change reaches the shared workspace, so `options.access` sets the ceiling:

| Level | Reads | Changes |
|---|---|---|
| `all` (default) | run | run |
| `ask-changes` | run | ask first |
| `read-only` | run | are off |

The same ceiling covers the plugin's own reads and Metaview's tools, which are declared one by one: 43 read, 14 write,
seven send, three delete and one share. See [Writing changes](../guides/changes.md).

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
- [Configuration](../configuration.md): access levels, several accounts and the untested host.
- [Capabilities](../capabilities.md): every method and Metaview tool.
- [Errors](../reference/errors.md): the shape of a failure and the next step.
