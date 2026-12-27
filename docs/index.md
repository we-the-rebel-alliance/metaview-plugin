# Metaview plugin for OpenCode

Metaview is the recruiting interview product: interviews, transcripts, AI notes, candidates, screening, sourcing, job
posts and reports. This plugin connects OpenCode to Metaview through Metaview's own MCP server, so an agent can find and
read that work and change it within the access you allow.

It is for recruiters, hiring managers and interviewers who work in Metaview and OpenCode: the conversations a candidate
had, what interviewers wrote about them, and the briefs and feedback an agent drafts from that evidence. Several
Metaview workspaces can be signed in at once, one account alias per workspace.

## How it fits together

```mermaid
flowchart LR
  Agent["OpenCode agent"] --> Plugin["Metaview plugin"]
  Plugin -->|"status, probe, events_list"| Reads["Metadata reads"]
  Plugin -->|"MCP tools"| MCP["Metaview's MCP server, one per alias"]
  MCP --> Metaview["Your Metaview workspace"]
```

OpenCode holds every credential and owns sign-in. The plugin stores no token, verifies only the signed-in owner and
workspace through `probe` (not OAuth scopes), and reads a conversation's content through Metaview's own tools under
that tool's permission rule. The two metadata sources stay free because they pin explicit metadata-only fields, even
for report-scoped reads; raw reads that
can generate summaries or evaluate AI fields ask first. Only seven typed changes are journaled by this plugin: free
paths (`plan_snippet`, `plan_ai_field`, `plan_job_post_suggestion` and company-context-only `plan_screen_plan`) and paid
paths (notes, Reports, sourcing and scoring screen-plan changes, which preview an unknown credit price and ask freshly
before running) both dispatch after the person confirms. Raw mutation tools
work by class: for the seven action-backed tools, the vendor's own tool asks every time and the action shows more before
you decide (`read-only` still refuses them, and a commit asks once); strict-class calls and the credit-spending
tools including enrichment and screening outreach ask every time through the per-call classifier, ordinary
non-spending writes follow the person's rules, and a person's own later rule can override a generated rule. Each typed
commit asks the host before dispatch; free paths run one declared tool, paid paths ask freshly with an unknown credit
price and no saved answer. No action-grant verifier is wired, so a grant token fails
closed with `GRANT_INVALID`.

## Where to start

| Goal | Page |
|---|---|
| Read what this repository is for, publishes and runs as | [Contract](reference/contract.md) |
| Install the plugin and sign in | [Installation](getting-started/installation.md) |
| Ask the first question | [Quick start](getting-started/quickstart.md) |
| Read an interview and prepare a brief | [Reading an interview](guides/interviews.md) |
| Change something in Metaview | [Writing changes](guides/changes.md) |
| Set every option | [Configuration](configuration.md) |
| Read each method, source and Metaview tool | [Capabilities](capabilities.md) |
| Follow new conversations in an automation | [Automations](automations.md) |
| When a call fails | [Troubleshooting](guides/troubleshooting.md) |
| Work on the plugin | [Architecture](development/architecture.md) |
