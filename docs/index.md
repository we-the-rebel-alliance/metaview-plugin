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

OpenCode holds every credential and owns sign-in. The plugin stores no token, and every read of a conversation's
content is one of Metaview's own tools, under that tool's permission rule.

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
