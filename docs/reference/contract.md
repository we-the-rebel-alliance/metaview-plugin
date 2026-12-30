# Contract

What this repository is for, what it is not for, what it publishes, what it consumes and who runs it. The
[repository style](https://github.com/we-the-rebel-alliance/principles/blob/master/how-we-work/repository-style.md#the-contract)
asks every repository to state the same five lines; this page is the full version.

- **For:** anyone who works with Metaview interviews in OpenCode. It finds and reads interviews, transcripts, AI
  notes, candidates, scorecards, reports, sourcing, referrals, screening, sequences and job posts through Metaview's
  73 MCP tools; follows new conversations as a cursor-based free metadata feed that pins metadata-only fields; reads
  screening screens, Application Reviews and saved Reports as free metadata snapshots; reads the signed-in person and
  workspace; previews and commits nine typed changes (paid ones preview an unknown credit price); uses contract v0.8.3
  allow-by-default permissions under `options.access: "all"` (`ask-changes` prompts before every mutating method,
  `read-only` denies every mutating method, and manifest `effect: "deny"` entries and user OpenCode `ask` or `deny`
  rules always apply); routes the nine action-backed raw tools through their typed action and calls out raw reads that
  can generate summaries or evaluate AI fields and the sensitive credit-spending or reranking mutations so the agent
  confirms in chat first, while ordinary writes follow the person's rules; and keeps several workspaces apart, one
  account alias and sign-in each. Every hiring decision stays with the person.

- **Not for:** the contract between a plugin and its host, which
  [`plugin-contract`](https://github.com/we-the-rebel-alliance/plugin-contract) holds; OpenCode's engine, sign-in and
  MCP client, which OpenCode holds; or the Metaview product itself, its recording, transcription and interview
  experience, which Metaview holds. This repository is Metaview's tools and its declared metadata sources for an OpenCode
  session alone, not an MCP server or a client library for other software to import.

- **Publishes:** a GitHub Release for each release tag, such as
  `v0.0.11`, which holds:

  - the packed plugin tarball, whose manifest `capabilities.version` is 2 and which is built on plugin-contract
    v0.8.3;
  - `conformance.json`, the conformance report for that package;
  - `SHA256SUMS`, the SHA-256 digest of each file in the release.

  Nothing is published to npm; a consumer installs the tarball or pins the tag, as
  `github:we-the-rebel-alliance/metaview-plugin#v0.0.11` does. The docs site is published separately to GitHub
  Pages from `master`, not as a release artefact.

- **Consumes:** from other repositories and the vendor:

  - [`@we-the-rebel-alliance/plugin-contract`](https://github.com/we-the-rebel-alliance/plugin-contract) v0.8.3,
    pinned in `package-lock.json` to commit `cccf84a31421717b335bde9f7d06bf86e5a863ec`. It is a development
    dependency; the runtime modules the plugin uses are bundled into `dist/index.js`.
  - OpenCode's `@opencode/plugin` API, pinned in `devDependencies`; the plugin targets OpenCode 2.6.7, with no binary
    yet listed as tested, and other releases start and report untested status.
  - Metaview's MCP server at `https://mcp.metaview.ai/mcp`, the vendor's live service, which carries no version pin.

- **Run by:** the OpenCode hosts that install it: a person's OpenCode from the release tag, and an app's host from
  its curated plugin pin. `deploy` does not run it.

## The line in code

From `plugin-contract` it takes the manifest shape, the accounts module, the error table, the event and cursor model
and the one `register` call, all bundled at build time. From OpenCode it takes only the public `@opencode/plugin`
2.6.7 API. From Metaview it takes the vendor's 73 MCP tools and the declared read operations over the MCP server. It
imports no app or host internals and has no runtime dependency. Provider credits, plan usage and list prices stay
separate: credits are never converted to dollars, no zero-dollar placeholder is used for a paid call, and paid paths
show an unknown price on the preview and on any permission prompt; under `ask-changes` their commits ask freshly
before dispatch.
