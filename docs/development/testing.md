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
| `npm run bundle` | `dist/index.js` is built from `src/index.ts` with esbuild, and CI fails when the committed file differs |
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
| `test/sign-in.test.ts` | the neutral presentation sidecar, neutral and alternate-brand screens, synthetic host scope rendering, callbacks and wrong-account attempts |
| `test/skills-content.test.ts` | declared tool references and the shipped skill guidance on routing, personal data, aggregates, ATS scope, confirmation, ranking, sharing, raw mutation classes and truthful scope reporting |
| `test/grants.test.ts` | the contract's recorded action-grant fixture: one valid and the four refusals the contract names, verified with a synthetic test public key only |
| `test/host.test.ts` | the 2.6.7 host and the untested status for other releases |
| `test/host/skills.test.ts` | every `skills/*/SKILL.md` is registered, and every alias's server, on the real OpenCode 2.6.7 host |
| `test/host/events.test.ts` | `events_list` answers over the RPC door, past the page schema's pattern keywords |
| `test/account-events.test.ts` | a changed account writes its one event and an unchanged status writes none |
| `test/pack/pack.test.ts` | the packed tarball's files, an install with scripts disabled and the server entry it exports |
| `test/unit/docs.test.ts` | the install tag, the supported host and beta version wherever they are named, the changelog and the docs layout |
| `test/unit/lockfile.test.ts` | the contract's `git+https` pin and no `cross-spawn` inside GHSA-ghv9-86vm-4v8m |
| `test/unit/notice.test.ts` | every package in the bundle has its heading and licence text in NOTICE |
| `test/unit/skills.test.ts` | the frontmatter of every skill, every YAML block form and a malformed file's refusal |
| `test/unit/policy.test.ts` | contract v0.8.3 allow-by-default: every method allows under `all` unless a user rule asks or denies, `ask-changes` asks and `read-only` denies every mutating method, manifest `effect: "deny"` always refuses, the 27 raw MCP mutations keep their class and effect declarations, and the plugin does not intercept the vendor tools |
| `test/unit/repository-style.test.ts` | the README's sections and links, the docs site and its jobs, and no legacy word |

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
