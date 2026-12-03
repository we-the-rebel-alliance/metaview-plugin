# CI

Every check runs on the organisation's own runners: the `boxd-public` scale set for this public repository. No job uses
a GitHub-hosted runner, and every action is pinned by commit.

## The required check

`ci` is the one required check, and it fails closed. The `plugin` job calls the organisation's reusable plugin CI,
pinned to the commit the organisation reviewed. Its checks report as `plugin / check`, `plugin / docs`,
`plugin / actionlint` and `plugin / install`, and its own aggregate as `plugin / ci`. The top-level `ci` job needs
`plugin`, runs with `if: always()`, and fails unless every result it needs succeeded. A failed or skipped job therefore
fails `ci`, instead of skipping it green.

| Check | Runs |
|---|---|
| `plugin / check` | the whole gate: lint, typecheck, the bundle and the committed-dist freshness check, the tests, conformance, docs drift and the forbidden scan |
| `plugin / docs` | `mkdocs build --strict` with the pinned requirements in `docs/requirements.txt` |
| `plugin / actionlint` | actionlint 1.7.12 over every workflow, with the org's runner labels |
| `plugin / install` | installs OpenCode 2.4.1 and the pushed commit as a plugin, then proves the package carries `dist/index.js` |
| `ci` | the aggregate required check; it needs `plugin` and fails unless it succeeded |

The gate is the same one a person runs locally with `npm ci --ignore-scripts && npm run check`; see
[Testing](testing.md).

## The other workflows

- `release` runs on a tag `v*`. It calls the organisation's reusable plugin release, pinned to the same commit. The
  reusable checks that the tag is on `master` and names `package.json`'s version, writes the conformance report from the
  committed `dist/`, packs the tarball, writes bare-name `SHA256SUMS` and checks the files against the sums, then creates
  a non-draft GitHub Release. It does not run the gate: the tag goes on a commit whose `ci` passed. See
  [Release](release.md).
- `docs` runs on a push to `master`. It calls the organisation's reusable docs publish, pinned to the same commit. The
  reusable builds the site strictly and publishes it to GitHub Pages; its own deploy job carries the condition, so a
  manual run from another branch builds and stops. The master turns Pages on; until then the site is not served.

## Pull requests

A pull request from a fork waits for approval before its jobs run. CI checks `master` and every pull request; it never
pushes to a branch.
