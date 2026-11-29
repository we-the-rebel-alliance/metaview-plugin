# Troubleshooting

| Symptom | Next step |
|---|---|
| `NEEDS_SIGN_IN` | Run `/connect` and choose the account's server, `metaview` or `metaview-<alias>`, then try again. |
| `ACCOUNT_REQUIRED` | Pass `account: "<alias>"`; the error lists the aliases. |
| `ACCOUNT_UNKNOWN` | Use an alias from `status.accounts`, or add it under `accounts` in `opencode.json`. |
| `CURSOR_INVALID` | Read again without the cursor, or pass the cursor with the account and `reports` scope that issued it. |
| `PERMISSION_DENIED` | Check `access` and the agent's own rules; a deny is final, and a read-only plugin refuses every change. |
| `HOST_UNTESTED` | Install OpenCode 2.4.1, or set `allowUntestedHost` deliberately. |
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
