# Installation

The beta targets OpenCode `2.6.7` with no host release yet marked tested; other releases start and report untested
status. You also need a Metaview account. Nothing else: the plugin has no
runtime dependency, and the built entry is committed, so the install needs no build step. Node 24 is needed only for the
development checks.

In Metaview you also need:

- **MCP integration** turned on for the workspace. An admin sets it in Metaview's workspace settings.
- **MCP for non-admins**, if you are not an admin of the workspace.
- a role that can see the conversations you want. Admins see every conversation in the workspace; members see their own
  and those shared with them. Which tools appear depends on the Metaview products you have, and reports, AI fields and
  full transcripts may need a paid Metaview plan.

## Add the plugin

```sh
opencode plugin add github:we-the-rebel-alliance/metaview-plugin#v0.0.0-beta.5
opencode reload
```

`v0.0.0-beta.5` is a beta release for OpenCode 2.6.7.

## Sign in

Open OpenCode and run `/mcps`, choose **metaview** and sign in for the default account. One account needs no options at all.
In a terminal, the same sign-in is:

```sh
opencode mcp auth metaview
```

Each alias is one Metaview MCP server: `metaview` for the default account and `metaview-<alias>` for the others. OpenCode
keys the OAuth per server, so two workspaces stay apart. The host owns the sign-in flow and shows the access it requests
before sign-in and whatever access report the provider supplies. The plugin receives no OAuth scope list and does not
verify granted scopes; it declares no scope descriptions, so unknown scope text is shown verbatim, and its `probe`
confirms only the signed-in owner and workspace, with no `scopes`. If the host reports a reduced grant, say what is
limited or unknown rather than claiming scope verification. A callback page only says that approval arrived; it is not
a verified connection. To change a server's workspace, sign it out with `opencode mcp logout metaview` and sign in
again. Check the account with `probe` before a read or change; if the owner is wrong, stop and switch alias.

## Several workspaces

One alias per Metaview workspace, each signed in on its own:

```jsonc
// opencode.json
{
  "plugins": [
    {
      "package": "github:we-the-rebel-alliance/metaview-plugin#v0.0.0-beta.5",
      "options": {
        "accounts": {
          "work": {},
          "personal": {}
        }
      }
    }
  ]
}
```

An alias has no fields: the sign-in decides the workspace. The alias `default` is served as `metaview`, and any other
alias as `metaview-<alias>`, so `work` is `metaview-work`. See [Accounts](../accounts.md) for the server names and the
cursor rules.

## Check the sign-in

Ask OpenCode for the plugin's status, or call it in Code Mode:

```js
await tools.metaview.status()
```

Every account's state is one line: `ready`, `needs_sign_in` or `error`. For an account that reads
`needs_sign_in`, open `/mcps` and choose its server, `metaview` or `metaview-<alias>`.

## Next

- [Quick start](quickstart.md): the first question.
- [Configuration](../configuration.md): every option and an example.
