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

- `access` is the ceiling for this plugin's methods and Metaview's pass-through tools. Contract v0.8.3 permissions are
  allow-by-default under `options.access: "all"`: every non-denied method runs by default unless a user OpenCode rule
  asks or denies. `ask-changes` prompts before every mutating method, `read-only` denies every mutating method, and
  manifest `effect: "deny"` entries and user OpenCode `ask` or `deny` rules always apply. Raw `search_conversations`,
  `group_conversations` and `get_chart_data` keep class `read` because they can generate summaries or evaluate AI
  fields with no reported price or measured usage; since they are reads they run at every level unless a user rule
  asks or denies, so confirm in chat before a bulk call. Paid typed writes preview an unknown credit price and, under
  `ask-changes`, ask freshly before dispatch with that unknown price on the prompt and no saved answer. The plugin also
  declares every raw Metaview mutation: the nine action-backed tools (`create_ai_field`, `create_snippet`,
  `generate_notes`, `give_application_review_candidate_feedback`, `resolve_job_post_suggestion`,
  `send_reports_message`, `send_sourcing_message`, `update_screen_outreach` and `update_screen_plan`) route through
  their typed action, which shows more before you decide; every other raw mutation works by class, with send, share,
  admin and delete calls mutating and the credit-spending or reranking tools (`enrich_candidate_contacts`,
  `manage_notes_sources`, `run_job_post_checks`, `give_sourcing_feedback`, `update_screen_outreach`,
  `update_application_review_icp`, `restore_application_review_icp`) carrying the per-call classifier declaration so
  the agent confirms in chat first. Ordinary non-spending writes follow the person's rules. The plugin does not proxy
  those vendor tools, and `status` names an agent whose own rules override the generated rules.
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
