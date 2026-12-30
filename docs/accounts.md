# Accounts

Several aliases at once, each signed in separately.

<!-- generated:accounts -->
Accounts are held by the **mcp** mechanism: the vendor's MCP server holds them.

The profile has no fields.
<!-- /generated:accounts -->

## Sign in

The mechanism is `mcp`: Metaview's own MCP server holds the credentials. OpenCode adds one server per alias, named
`metaview` for `default` and `metaview-work` / `metaview-personal` for the other aliases. Each server has its own OAuth,
so two aliases are two independent sessions. Open `/mcps`, choose the server and sign in, or in a terminal:

```sh
opencode mcp auth metaview
opencode mcp auth metaview-work
```

Each alias can belong to a different Metaview workspace, because the workspace is decided at sign-in.

## Host-owned sign-in and reported access

OpenCode owns the sign-in flow, the redirect, the credential and the account screen. The plugin supplies only neutral
provider copy and artwork in `presentation.v1.json`; it never renders its own sign-in page, asks for a password, key or
token, or chooses a redirect. The sidecar records the administrator prerequisite for Metaview MCP integration.

The host shows the access it requests before sign-in and whatever access report the provider supplies. This plugin
receives no OAuth scope list and does not verify Metaview's granted scopes: it declares no `scopeDescriptions`, so
unknown scope text stays visible verbatim, and neither a missing nor a present scope name is a plugin verified fact.
Its `probe` confirms only the signed-in owner and workspace through `get_user_context`, and reports no `scopes`.
After a callback, the screen says that approval arrived, not that the account is connected; the host performs its own
connection check. A mismatched host, subject, workspace, provider, alias or attempt fails without showing another
account.
If `probe` or the host report names another owner than the person expected, stop and switch alias before reading or
changing anything; if the host reports a reduced grant or a call returns `PERMISSION_DENIED`, say what is limited or
unknown rather than claiming scope verification.

## Picking an account

Pass `account: "<alias>"` on `probe`, `events_list`, `conversations_list`, `screens_list`, `application_reviews_list`,
`reports_list` and every `plan_*` write. `status` takes no account: it reports every alias, and `register` refuses an
`account` field on it as `INPUT_INVALID`. Metaview's
pass-through tools are named per server, so the agent picks the alias by the server prefix (the metaview_ prefix for the first
account, `metaview-work_` for `work`).

With two aliases and no account, a call is refused with `ACCOUNT_REQUIRED`, whose next step lists the aliases. An alias
the plugin does not serve is `ACCOUNT_UNKNOWN`.

Cursors are bound to the account. A cursor issued for `work` and passed with `personal` is `CURSOR_INVALID`, never a
silent restart. A digest cursor whose boundary row was deleted or cannot be resolved is also `CURSOR_INVALID`, rather
than skipping other conversations at that start. A plan belongs to the account its preview named: another alias's
commit is refused with
`PLAN_INVALID` or `ACCOUNT_MISMATCH` before any provider call. Each own read refuses another source name with
`SOURCE_UNKNOWN`; `probe` accepts `conversations`, `conversations-list`, `screens`, `application-reviews` and `reports`.

Disconnecting, revoking or replacing the credential behind one alias affects only that alias. Every other alias keeps
its own session; an alias reused for a different workspace is checked again by `probe` before use.

## Status

`status` lists every alias in the order the options name them, with `ready`, `needs_sign_in` or `error`. A failure's
reason is one line of at most 160 characters, with query values, bearer credentials and token-shaped words replaced.
`accounts_list` returns every configured alias with its server, non-secret label and `active` state without mutating
active credentials; disconnecting or revoking one alias affects only that alias.
