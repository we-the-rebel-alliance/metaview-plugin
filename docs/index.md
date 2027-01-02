# Metaview plugin for OpenCode

Metaview is the recruiting interview product: interviews, transcripts, AI notes, candidates, screening, sourcing, job
posts and reports. This plugin connects OpenCode to Metaview through Metaview's own MCP server, so an agent can find and
read that work and change it within the access you allow.

It is for recruiters, hiring managers and interviewers who work in Metaview and OpenCode: the conversations a candidate
had, what interviewers wrote about them, and the briefs and feedback an agent drafts from that evidence. Several
Metaview workspaces can be signed in at once, one account alias per workspace.

## How it fits together

The table reads as directed links from the source to the target.

| Source | Through | Target |
|---|---|---|
| OpenCode agent | leads to | Metaview plugin |
| Metaview plugin | `status`, `probe`, `events_list` | Metadata reads |
| Metaview plugin | MCP tools | Metaview's MCP server, one per alias |
| Metaview's MCP server, one per alias | reads | Your Metaview workspace |

OpenCode holds every credential and owns sign-in. The plugin stores no token, verifies only the signed-in owner and
workspace through `probe` (not OAuth scopes), and reads a conversation's content through Metaview's own tools under
that tool's permission rule. The five metadata sources stay free: the conversation sources pin explicit metadata-only
fields even for report-scoped reads, and the screens, Application Reviews and Reports snapshots read job-level metadata
only; raw reads that can generate summaries or evaluate AI fields keep class `read` with unknown cost, so confirm in
chat before a bulk call. Only nine typed changes are journaled by this plugin: free paths (`plan_snippet`,
`plan_ai_field`, `plan_job_post_suggestion`, company-context-only `plan_screen_plan`, `plan_screen_outreach` and
`plan_application_review_decision`) and paid paths (notes, Reports, sourcing and scoring screen-plan changes, which
preview an unknown credit price) both dispatch after the person confirms. Contract v0.8.3 permissions are allow-by-default
under `options.access: "all"`: every non-denied method runs by default unless a user OpenCode rule asks or denies;
`ask-changes` prompts before every mutating method, `read-only` denies every mutating method, and manifest
`effect: "deny"` entries and user OpenCode `ask` or `deny` rules always apply. Raw mutation tools work by class: the
nine action-backed tools route through their typed action, which shows more before you decide, sensitive
credit-spending and reranking tools carry the per-call classifier declaration so the agent confirms in chat first, and
ordinary non-spending writes follow the person's rules. Each typed commit is a mutating method, runs one declared
tool, and under `ask-changes` asks freshly with an unknown credit price on paid paths and no saved answer. No
action-grant verifier is wired, so a grant token fails closed with `GRANT_INVALID`.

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
