# Configuration

The options and their defaults, generated from `capabilities.options`.

<!-- generated:configuration -->
| Option | Type | Default | Description |
|---|---|---|---|
| `access` | `all` \| `ask-changes` \| `read-only` | `"all"` | How much the plugin's methods and Metaview's pass-through tools may do. |
| `accounts` | object | none | One profile per account alias; each alias has its own Metaview MCP server and sign-in. |
| `oauth` | object | none |  |
| `allowUntestedHost` | boolean | `false` | Accepted and has no effect. The plugin starts on other OpenCode versions, and status reports them as untested. |
<!-- /generated:configuration -->

## Configure two accounts

```json
{
  "access": "ask-changes",
  "accounts": {
    "work": {},
    "personal": {}
  },
  "allowUntestedHost": false
}
```

- `access` is the ceiling for this plugin's methods. `all` runs every read and each typed write after its plan is
  confirmed and the host asks freshly on its `commit_*`; `ask-changes` asks before every non-read, and `read-only` refuses one.
  Raw `search_conversations`, `group_conversations` and `get_chart_data` keep class `read` but ask at every level
  because they can generate summaries or evaluate AI fields with no reported price or measured usage. Paid typed writes
  preview an unknown credit price and ask freshly before dispatch at every level. The plugin also declares every raw
  Metaview mutation: the seven action-backed tools (`create_ai_field`, `create_snippet`, `generate_notes`,
  `resolve_job_post_suggestion`, `send_reports_message`, `send_sourcing_message` and `update_screen_plan`) carry
  `effect: "ask"`: the vendor's own tool asks every time; the action shows more before you decide (`read-only` still
  refuses them, and a commit asks once with its fresh inner call id); every other raw mutation works by class, with strict classes and the credit-spending tools
  `enrich_candidate_contacts`, `manage_notes_sources`, `run_job_post_checks`, `give_sourcing_feedback` and
  `update_screen_outreach` asking every time through `classifyMcpCall`, ordinary non-spending writes following the
  person's rules, and `read-only` denying every non-read call. The plugin does not proxy those
  vendor tools, and `status` names an agent whose own rules override the generated rules.
- `accounts` is one profile per alias. Metaview decides the workspace at sign-in, so a profile has no fields; the alias
  is the name the MCP server and the permission resource use.
- `allowUntestedHost` is reserved. Leave it `false`: the beta targets OpenCode 2.6.7; other releases start and report
  untested status.

## Narrow one tool

A rule in an agent's own `permissions` wins for one action, and a later matching rule can override a generated rule;
`status` names any agent whose own rules override the generated rules. Metaview's tools are permitted per alias, as
`metaview_<tool>` for the first account and `metaview-<alias>_<tool>` for the others. The plugin's own methods are
`metaview.<method>`.

```json
{
  "permissions": [
    { "action": "metaview.events_list", "resource": "*", "effect": "deny" },
    { "action": "metaview-work_update_screen_outreach", "resource": "*", "effect": "deny" }
  ]
}
```

Replace either action with the method or tool from the capabilities table. A rule that names no real action changes
nothing.
