# Contract

What this repository is for, what it is not for, what it publishes, what it consumes and who runs it. The
[repository style](https://github.com/we-the-rebel-alliance/principles/blob/master/how-we-work/repository-style.md#the-contract)
asks every repository to state the same five lines; this page is the full version.

- **For:** anyone who works with Metaview interviews in OpenCode. It finds and reads interviews, transcripts, AI
  notes, candidates, scorecards, reports, sourcing, referrals, screening, sequences and job posts through
  Metaview's 73 MCP tools; follows new conversations as a cursor-based feed of metadata; reads the signed-in person
  and workspace; and keeps several workspaces apart, one account alias and sign-in each. Every hiring decision stays
  with the person.

- **Not for:** the contract between a plugin and its host, which
  [`plugin-contract`](https://github.com/we-the-rebel-alliance/plugin-contract) holds; OpenCode's engine, sign-in and
  MCP client, which OpenCode holds; or the Metaview product itself, its recording, transcription and interview
  experience, which Metaview holds. This repository is Metaview's tools and three metadata reads for an OpenCode
  session alone, not an MCP server or a client library for other software to import.

- **Publishes:** a GitHub Release for each `v<version>` tag, holding:

  - the packed plugin tarball, whose manifest `capabilities.version` is 1 and which is built on plugin-contract v0;
  - `conformance.json`, the plugin-contract v0 conformance report;
  - `SHA256SUMS`, the SHA-256 digest of each file in the release.

  Nothing is published to npm; a consumer installs the tarball or pins the tag, as
  `github:we-the-rebel-alliance/metaview-plugin#v0.0.8` does. The docs site is published separately to GitHub Pages
  from `master`, not as a release artefact.

- **Consumes:** from other repositories and the vendor:

  - [`@we-the-rebel-alliance/plugin-contract`](https://github.com/we-the-rebel-alliance/plugin-contract) v0.0.0-beta,
    pinned in `package-lock.json` to commit `06404083bb6a9f201e05c95410afefcbee0ca570`. It is a development
    dependency; the runtime modules the plugin uses are bundled into `dist/index.js`.
  - OpenCode's `@opencode/plugin` 2.6.4 host API, pinned exactly in `devDependencies`; the plugin accepts hosts from
    2.5.1 to below 2.7.0 and is tested on 2.6.4.
  - Metaview's MCP server at `https://mcp.metaview.ai/mcp`, the vendor's live service, which carries no version pin.

- **Run by:** the OpenCode hosts that install it: a person's OpenCode from the release tag, and an app's host from
  its curated plugin pin. `deploy` does not run it.

## The line in code

From `plugin-contract` it takes the manifest shape, the accounts module, the error table, the event and cursor model
and the one `register` call, all bundled at build time. From OpenCode it takes only the public `@opencode/plugin`
2.5.1 API. From Metaview it takes the vendor's 73 MCP tools and two read operations over the MCP server. It imports no
app or host internals and has no runtime dependency.
