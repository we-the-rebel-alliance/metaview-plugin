# Testing

You need Node 24.

```sh
npm ci --ignore-scripts
npm run check
```

`npm run check` is the whole gate, in the order CI runs it:

| Step | What it proves |
|---|---|
| `npm run lint` | Biome's recommended lint rules pass |
| `npm run typecheck` | the sources and tests typecheck under strict settings |
| `npm run bundle` | `dist/index.js` and `dist/answer.js` are built from `src/index.ts` and `src/answer.ts` with esbuild, and CI fails when the committed files differ |
| `npm test` | the unit, host, pack and fixture tests |
| `npx plugin-kit check` | conformance T0 and T1, the doc file set, the forbidden patterns and no bundled kit |
| `npx plugin-kit docs --check` | every generated doc section matches the manifest |

## The suites

| Suite | Proves |
|---|---|
| `test/accounts.test.ts` | one MCP server per alias, the default server and a bad-alias refusal |
| `test/provider.test.ts` | the pages, cursors, report-scoped metadata fields, scope, probe, refusals, exact actor ids and contact-like value handling |
| `test/handlers.test.ts` | every handler's answer, checked with the contract's own consumer check |
| `test/fixture.test.ts` | every recorded conformance answer replays through the handlers without drift |
| `test/manifest.test.ts` | the v2 package and targeted 2.6.7 host, the 101-method table by class, the 73 pass-through tools, the five private sources, combined action effects, titled form fields, the nine actions, description budgets and the handler table |
| `test/conversations-list.test.ts` | the `conversations-list` table: its rows, its bounds, its refusals and contact-like cell handling |
| `test/snapshots.test.ts` | the screens, Application Reviews and Reports snapshots: their metadata rows, bounds, refusals, secret and contact-like screening, byte limits and malformed-answer refusals |
| `test/actions.test.ts` | the nine preview and commit pairs, each commit's one vendor tool and parameters, the structured free and unknown-price credit preview costs, and the plan a commit must read |
| `test/beta-scenarios.test.ts` | synthetic conversations, personal metadata filtering, scope and account mismatches, whole-source consent, declined and confirmed changes, paid previews disclosing unknown credits, replay, a failed write with no retry, workspace-only snippets, raw mutation and paid-read policy and the feed's one bus signal |
| `test/synthetic-verification.test.ts` | the counted provider double: a screening outreach update declined at a real `ask-changes` confirmation, an accepted outreach update whose response is lost and replayed with one validated state transition, similar passages and summaries kept out of metadata answers, and the registered recorded-only conversation feed returning 3 work and 1 personal rows across overlapping pages, absence of the unrecorded rows, and a fresh restart, with the inclusive explicit-false reads checked separately and accounts apart |
| `test/conformance/synthetic-fixture.test.ts` | the trusted programmatic Metaview fixture: two synthetic aliases, all 73 declared vendor tools, all 27 mutating raw routes and all 9 action commits with independent operation, account, target and ordered before/after state transitions, exact vendor arguments and responses, malformed, wrong-account/server, missing or stale job post, suggestion/post/version and review-candidate binding, sourcing-search candidate membership, cross-account job-post ownership, all personal job post routes and refusals, null-only or no-op update, notes-source read and exact time-filter controls with zero effects or state on refusal, continuous ordered attempt records including rejected and malformed calls, factory return substitution controls against the immutable pre-factory expectation, exact recursive frozen public own-data descriptors, separate genuine factory graphs, originating-kit complete serialised data and actual adapter identity/behaviour, hidden callback, tool, uncertainty and ownership substitutions, separate public instances, a post-application fault leaving one actual effect, state and failed attempt, and opt-in newer-kit options and MCP status without widening pinned permissions |
| `test/host/synthetic-fixture.test.ts` | the byte-checked packed server entry on OpenCode 2.6.7 with local synthetic vendor tools: exact independent preview, commit, replay and raw replies, all nine action previews, declined asks, approved asks and replays with awaited exact permission prompts and continuous ordered attempts, the complete 73-tool inventory per alias, all 27 raw mutating routes, plugin MCP guard declines and approvals with specific permission denials, fresh personal raw and action approvals with complete independent state, durable dynamic account alias storage and server registrations checked before permission, after approval and after reopening from a file database across declined and approved add and remove operations with fresh permissions and no provider work, exact full conversation events across three host restarts including exact relative time filters, final-cursor resume and wrong-owner/wrong-alias refusals on both page and final cursors, an uncertain post-application fault whose replay makes no second write, and personal action routing with the refused work-only commit's rejected provider attempt |
| `test/sign-in.test.ts` | the neutral presentation sidecar, neutral and alternate-brand screens, synthetic host scope rendering, callbacks and wrong-account attempts |
| `test/skills-content.test.ts` | declared tool references and the shipped skill guidance on routing, personal data, aggregates, ATS scope, confirmation, ranking, sharing, raw mutation classes and truthful scope reporting |
| `test/grants.test.ts` | the contract's recorded action-grant fixture: one valid and the four refusals the contract names, verified with a synthetic test public key only |
| `test/host.test.ts` | the 2.6.7 host and the untested status for other releases |
| `test/host/skills.test.ts` | every `skills/*/SKILL.md` is registered, and every alias's server, on the real OpenCode 2.6.7 host |
| `test/host/events.test.ts` | `events_list` answers over the RPC door, past the page schema's pattern keywords |
| `test/host/raw-routes.test.ts` | raw `group_conversations` and `get_chart_data` answer across the two synthetic accounts with recorded-only defaults (3 work and 1 personal) and with unrecorded rows included (4 and 2), and `search_conversations` surfaces exact transcript lines with conversation, speaker and range plus the missing-transcript case through the embedded OpenCode 2.6.7 SDK tool domain, rendered through the local answer formatter |
| `test/answer.test.ts` | the shipped local answer formatter: exact speaker, range, quote and safe returned link from actual transcript fields, nested speaker-like quote boundaries, validated ranges and chronology, CRLF/LF speaker rows and multiline fail-closed, unsafe display controls, contradictions before selectors, credential-shaped evidence refused without echo, near-identical passages kept apart, ambiguous or missing evidence explicitly unavailable, no summary as verbatim, no raw ids outside the link, separate accounts and no network call |
| `test/account-events.test.ts` | a changed account writes its one event and an unchanged status writes none |
| `test/pack/pack.test.ts` | the packed tarball's files, an install with scripts disabled, the server entry it exports and actual packed synthetic host transcript outputs rendered through the packed `./answer` entry |
| `test/unit/docs.test.ts` | the install tag, the supported host and beta version wherever they are named, the changelog and the docs layout |
| `test/unit/lockfile.test.ts` | the contract's `git+https` pin and no `cross-spawn` inside GHSA-ghv9-86vm-4v8m |
| `test/unit/notice.test.ts` | every package in the bundle has its heading and licence text in NOTICE |
| `test/unit/skills.test.ts` | the frontmatter of every skill, every YAML block form and a malformed file's refusal |
| `test/unit/policy.test.ts` | contract v0.8.3 allow-by-default: every method allows under `all` unless a user rule asks or denies, `ask-changes` asks and `read-only` denies every mutating method, manifest `effect: "deny"` always refuses, the 27 raw MCP mutations keep their class and effect declarations, and the plugin does not intercept the vendor tools |
| `test/unit/repository-style.test.ts` | the README's sections and links, the docs site and its jobs, and no legacy word |

## Verification archive

The 30 December sweep evidence was recorded against archive version `0.0.10` with `fixtures/conformance.json` as the
synthetic descriptor and `test/synthetic-verification.test.ts` as the counted provider double. The synthetic
descriptor records 9 preview and commit action pairs, 5 private metadata sources and `accounts.real: false`. The nine
action declarations carry combined effects `notify` (9), `spend` (4) and `irreversible` (2), with no claimed undo.

| Verification target | Method-to-test mapping |
|---|---|
| Declined screening outreach | `plan_screen_outreach`, `commit_screen_outreach`: `test/synthetic-verification.test.ts` uses `access: "ask-changes"` through the registered `act` route and checks a real confirmation with `metadata.required: true` and no saved answer, zero provider attempts, zero mutations, zero state transitions and zero changed signals on a UUID screen; `test/actions.test.ts` and `test/fixture.test.ts` cover the preview and commit contract. |
| Accepted outreach and replay | `commit_screen_outreach`: `test/synthetic-verification.test.ts` validates the account, payload and active version in the provider double, applies one state transition to the UUID screen with the resulting outreach state, loses the response as `UNAVAILABLE`, then refuses a replay as `PLAN_USED` with no second attempt or transition; `test/actions.test.ts` covers the failed-write path for the other commits. |
| Exact quote provenance and missing evidence | `events_list`, `conversations_list`, `mcp:search_conversations`, `@we-the-rebel-alliance/metaview-plugin/answer`: `test/synthetic-verification.test.ts` keeps similar passages and summaries out of recorded-only metadata answers; `test/host/raw-routes.test.ts` checks the structural raw transcript response keeps similar passages on distinct conversation ids and speakers with exact range and text, keeps summary text separate from transcript text, and leaves a missing transcript unrecorded with no transcript field or link; `test/answer.test.ts` and `test/pack/pack.test.ts` verify the shipped local `renderTranscriptAnswer` on actual host and packed host outputs, including ambiguous, summary, unsafe-link, raw id and cross-account cases; `test/skills-content.test.ts` and `test/unit/docs.test.ts` require the shipped route guidance. |
| Conversation feed counts | `events_list`: `test/synthetic-verification.test.ts` reads through the registered RPC route across overlapping raw pages and a fresh restart and returns the recorded-only alias totals (work 3, personal 1) with the unrecorded rows absent; separate explicit-false inclusive reads of the double return the inclusive totals (work 4, personal 2); it refuses a cross-account cursor and keeps account rows separate. |
| Raw aggregate tools | `mcp:group_conversations`, `mcp:get_chart_data`: `test/host/raw-routes.test.ts` calls both raw routes on the embedded OpenCode 2.6.7 SDK tool domain for the two synthetic vendor accounts, checks the recorded-only default counts (work 3, personal 1), the unrecorded-inclusive counts (work 4, personal 2, matching the fixture) and account call separation; `test/manifest.test.ts` and `test/skills-content.test.ts` keep them class `read` with `effect: "ask"` and record that they are pass-through vendor tools with no plugin handler. |

| Conformance unproven path | Local evidence |
|---|---|
| `T1.cursor-persistence` (1) | `test/synthetic-verification.test.ts` resumes an `events_list` cursor in a fresh runtime and provider double; `test/provider.test.ts` covers same-start, digest-anchor and owner-swap cursor refusal. |
| `T1.replay-safe` (9) | `test/synthetic-verification.test.ts` covers the uncertain and replayed outreach commit; `test/actions.test.ts` and `test/beta-scenarios.test.ts` cover all nine plans and commits; `test/fixture.test.ts` replays every recorded action answer. |
| `T1.rpc-confirmation` (9) | `test/synthetic-verification.test.ts` covers the declined outreach commit at a real `ask-changes` confirmation over the registered `act` route; `test/beta-scenarios.test.ts` covers declined and confirmed plans over real `act`; `test/unit/policy.test.ts` covers the access levels for every method. |
| `T1.synthetic-fixture` (1) | `fixtures/conformance.json` is the generated synthetic double with `accounts.real: false`; `test/synthetic-verification.test.ts` counts the provider double's calls and effects for the sweep paths. |

The issue #236 programmatic fixture covers the same 20 historical gaps independently with synthetic samples and local
transports only:

| Historical gap | Fixture evidence |
|---|---|
| `T1.cursor-persistence` (1) | `test/host/synthetic-fixture.test.ts` reads exact full `events_list` pages (9001 to 9002, then 9003 to 9004 across a restart), resumes the final cursor after another restart with no further events, checks the ordered owner and search attempts read only the active alias, and refuses a work cursor under `personal` and under a different signed-in owner as `CURSOR_INVALID`. The direct fixture test also proves an exact one-second `default:start_time` filter returns no conversations and a one-second absolute window returns only its match. |
| `T1.synthetic-fixture` (1) | `test/conformance/synthetic-fixture.test.ts` proves the trusted `syntheticProviderFixture` value, 36 exact expected effects and ordered state transitions, 73 declared tools, 27 mutating arguments, notes-source list reads without effects, no-op and stale-version refusals, continuous attempt records, adapter consumption through the fixture factory, and `createFixture` matching an immutable complete pre-factory expectation against substituted plugin or conversation returns, with opt-in newer-kit options and MCP status. |
| `T1.rpc-confirmation` (9) | `test/host/synthetic-fixture.test.ts` previews every action over the packed RPC door with its complete independent plan reply, declines its ask with one awaited exact prompt (action, resource, alias, decision), `PERMISSION_DENIED`, the specific declined next step, no earlier dispatch and zero provider attempts, effects or state change, then approves its fresh ask with one exact write attempt and the expected effect and state. Raw MCP guard prompts are checked the same way with a `Permission.DeclinedError` refusal. Dynamic account add and remove are also reopened from durable storage after declined and approved prompts with zero provider attempts, effects or state change. |
| `T1.replay-safe` (9) | `test/host/synthetic-fixture.test.ts` replays every approved action plan over the packed RPC door and receives the identical complete commit answer with zero second attempts, zero new effects, unchanged state and the same continuous ordered attempt record. |

`test/conformance/synthetic-fixture.ts` exports `createFixture(factory = syntheticProviderFixture)`; the optional
second argument passes newer-kit `options` and `mcpStatus` controls only when a caller supplies them. It calls the
supplied factory once with one argument and validates the immutable pre-factory public expectation through exact
recursive frozen own-data descriptors, without claiming the caller's trust check. `createFixture()` trusts its own
matching verifier; tests in `test/support/observed-fixture.ts` copy the exact installed contract distribution into a
disposable clean graph and a disposable instrumented graph with a test-only export of that copy's own
`serializeSyntheticFixture`, leaving dependencies and public exports untouched. Those tests verify the originating
kit's complete serialised data, actual adapter identities and callback behaviour, and fail on hidden callback, tool,
uncertainty or ownership substitutions. `createMetaviewFixtureProvider(observation)` consumes only the observed
serialised tools and adapter and exposes an opt-in post-effect fault for the uncertain replay proof.

The fixture lists all 73 vendor tools, gives exact positive arguments for all 27 mutating tools, and declares expected
effects for the nine action commits and 27 raw mutations only. Dynamic account add and remove are host-state writes,
so the fixture supplies their positive inputs for RPC confirmation and does not fabricate provider effects for them. The
packed host test validates their actual host state, complete alias and server lists before and after, both sibling
identities, awaited exact permission prompts and durable state reopened from a file database across declined and
approved add and remove operations with zero provider attempts or effects. It also checks the personal refused commit
records its rejected provider attempt in the continuous ordered attempt list.

These are direct fixture and packed host tests, not a generic `runConformance` report and not a release qualification.
The pinned contract v0.8.3 conformance worker cannot accept a programmatic fixture through the CLI, cannot list the
fixture mock MCP tools in the host tool context the Metaview provider reads, and treats dynamic account writes as direct
provider mutations. Those generic conformance checks still require shared host support before they can measure this
plugin's MCP-backed routes; the fixture and direct host tests document and exercise the provider contract locally until
that support exists.

The displayed-answer plugin path is shipped in the development tree and next release and verified locally: the package
`./answer` entry formats exact cited transcript responses deterministically without a network call, model turn or
fabricated answer; the published v0.0.11 release does not export `./answer`. The remaining
integration requirement is outside plugin control: a compatible host or agent must call `renderTranscriptAnswer` for
its displayed quotes and not emit unformatted prose; verifying an actual model answer uses that route requires an agent
integration outside these plugin tests. These tests make no LLM turn and use no fake answer implementation.

The conformance CLI cannot import a programmatic fixture, so these local regressions map the unproven paths without
changing the release report's unproven list.

## Fixtures

`fixtures/conformance.json` is the plugin's evidence to the conformance kit. `npm run fixtures` rebuilds it from the
deterministic fake Metaview MCP executor in `test/support/`, with synthetic aliases and `accounts.real: false` so it
claims no signed-in account provenance, and `test/fixture.test.ts` replays every recorded answer through the handlers
so the fixture cannot drift. Paid action commits are recorded with their vendor tool answers and unknown-price credit
preview costs, as the stock OpenCode path runs them under the access rules and permission gate.

`test/fixtures/live-tools.json` keeps 67 live-observed tools with schemas and annotations plus six offline signature-only
referral and Reports entries with no input schema or annotations; `test/fixtures/provenance.json` states both counts
and records the conformance fixture as a generated synthetic double. `test/fixtures/sign-in.json` holds synthetic
host-only screen inputs; their `requestedScopes` and `grantedScopes` exercise the host presentation view and are not
Metaview scope captures or plugin-verified OAuth scopes. The plugin's `probe` reports no scopes.
`test/beta-scenarios.test.ts` builds its synthetic conversations in code, with no real person or workspace. The
fixture records all five sources (the events feed, four snapshots) and all nine actions through the fake server.
`test/grants.test.ts` verifies the contract's recorded grant cases against the fixture's synthetic public key only.
The production entry wires no action-grant verifier or key, so a call carrying a grant token fails closed with
`GRANT_INVALID`; `test/support/register.ts` supplies an ephemeral test key pair and store only for tests.

The plugin has no real Metaview workspace in CI. Once one exists, record from two real accounts with
`npx plugin-kit record --account work` and `--account personal`, and replace `scripts/record-fixture.mjs`. `plugin-kit
record` redacts credentials, emails, phone numbers and home directories before it writes.

## The contract pin

`package.json` pins the contract to
`git+https://github.com/we-the-rebel-alliance/plugin-contract.git#v0.8.3` (commit
`cccf84a31421717b335bde9f7d06bf86e5a863ec`), and moves the pin with the contract's
release. Never copy a contract module into this repository.

The committed `package-lock.json` records the contract's repository over `git+https`, so a fresh `npm ci` needs no SSH
key. Keep it that way; the reusable CI also rewrites an `ssh://git@github.com/` URL to HTTPS for an older lockfile.

## The docs site

```sh
python3 -m venv .cache/docs-venv
.cache/docs-venv/bin/pip install -r docs/requirements.txt
.cache/docs-venv/bin/mkdocs build --strict
```

The virtual environment lives in `.cache`, outside the tree `plugin-kit check` scans, and Git ignores it. Every page is
in the `nav`: `mkdocs build --strict` fails on one that is not, and on a relative link that does not resolve.

## Contributing

[CONTRIBUTING.md](https://github.com/we-the-rebel-alliance/metaview-plugin/blob/master/CONTRIBUTING.md) has the pull
request rules, the manifest-first order for a new capability and the release steps.
