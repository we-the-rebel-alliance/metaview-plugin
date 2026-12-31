# Troubleshooting

| Symptom | Next step |
|---|---|
| `NEEDS_SIGN_IN` | Open `/mcps`, choose `metaview` or `metaview-<alias>` and sign in, or run `opencode mcp auth <server>`, then try again. |
| `ACCOUNT_REQUIRED` | Pass `account: "<alias>"`; the error lists the aliases. |
| `ACCOUNT_UNKNOWN` | Use an alias from `status.accounts`, or add it under `accounts` in `opencode.json`. |
| `CURSOR_INVALID` | Read again without the cursor, or pass the cursor with the account and `reports` scope that issued it; a digest cursor whose boundary row is gone or cannot be resolved is also refused. |
| `PERMISSION_DENIED` | Check `access` and the agent's own rules; contract v0.8.3 is allow-by-default under `all` (every non-denied method runs unless a user rule asks or denies), `ask-changes` prompts before every mutating method, `read-only` denies every mutating method, manifest `effect: "deny"` entries and explicit user OpenCode `ask` or `deny` rules always apply, a later own rule can override a generated rule, `status` names an unguarded agent, and raw mutation tools follow their class and the access level. |
| `GRANT_INVALID` | This plugin wires no action-grant verifier or key, so a call carrying a signed grant token fails closed; commit through the host permission rule or ask path instead. |
| `HOST_UNTESTED` | The OpenCode release is untested; the beta targets 2.6.7 and the reserved `allowUntestedHost` option cannot override a missing required API. |
| `BUDGET_EXCEEDED` | A refusal where the configured bound stops the call; paid Metaview action previews show an unknown credit price, and under `ask-changes` their commits ask freshly with that unknown price and no saved answer. |
| `RATE_LIMITED` | Wait a minute, then retry the same call. |
| `UNAVAILABLE` | Check `status` and the account's server in `/mcps`; a server that needs sign-in is `NEEDS_SIGN_IN`. |

`status` reports the plugin's version, the OpenCode host, every alias's state and one next step. It reads no
conversation.

## A tool that is not there

Metaview's tools appear only for the products the workspace has. A missing tool usually means the workspace lacks that
product or the person's role cannot see it, not that the plugin is broken. The same is true of a report, an AI field or
a full transcript that needs a paid plan.

## A conversation you cannot see

What you can read follows your Metaview role: admins see every conversation in the workspace, members their own and
those shared with them. A conversation another interviewer kept private is not an error the plugin can work around.

## Next

- [Errors](../reference/errors.md): the shape of a failure and the full list of codes.
- [Accounts](../accounts.md): the server names and the cursor rules.
