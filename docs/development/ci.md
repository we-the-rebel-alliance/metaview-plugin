# CI

Every check runs on the organisation's own runners: the `boxd-public` scale set for this public repository. No job uses
a GitHub-hosted runner, and every action is pinned by commit.

## The required check

`ci` is the one required check, and it fails closed. The `plugin` job calls the organisation's reusable plugin CI at
`master` on OpenCode 2.6.7. Its checks report as `plugin / check`, `plugin / docs`, `plugin / actionlint` and
`plugin / install`, and its own aggregate as `plugin / ci`. The `brand` job runs the repository's own brand guard, the
`docs` job builds the site strictly, and `repo-check` calls the pinned organisation repository check v2. The top-level
`ci` job needs `brand`, `docs`, `plugin` and `repo-check`, runs with `if: always()`, and fails unless every result it
needs succeeded. A failed or skipped job therefore fails `ci`, instead of skipping it green.

| Check | Runs |
|---|---|
| `plugin / check` | the whole gate: lint, typecheck, the bundle and the committed-dist freshness check, the tests, conformance, docs drift and the forbidden scan |
| `plugin / docs` | `mkdocs build --strict` with the pinned requirements in `docs/requirements.txt` |
| `plugin / actionlint` | actionlint 1.7.12 over every workflow, with the org's runner labels |
| `plugin / install` | installs OpenCode 2.6.7 and the pushed commit as a plugin, then proves the package carries `dist/index.js` |
| `brand` | `bash scripts/check-brand.sh --self-test` fails on a planted name, then the guard passes the tree |
| `docs` | `mkdocs build --strict` with the pinned requirements in `docs/requirements.txt`, then the built-site check: the OpenMono and Inter faces, both licences, `--md-code-font: "OpenMono"`, `--md-text-font: "Inter"`, and no font host in any built file |
| `repo-check` | the pinned organisation repository standard v2 (`1d5cdcc4ce63e6419b3a53ed2f0ce13aa1f173d1`), with `scripts_ref` at the same commit, `kind: plugin`, `check_site_assets: true` and `check_llms: true`: the README's managed header and sections, the AGENTS.md baseline and its budget, CODEOWNERS, the font pins, the workflow pins and the house style; it also builds the site and rejects any loaded script, stylesheet, image or font from another host, and proves the site publishes a non-empty `llms.txt` |
| `ci` | the aggregate required check; it needs `brand`, `docs`, `plugin` and `repo-check`, and fails unless every one succeeded |

The gate is the same one a person runs locally with `npm ci --ignore-scripts && npm run check`; see
[Testing](testing.md).

## The other workflows

- `release` runs on a tag `v*`. It calls the organisation's reusable plugin release, pinned to the reviewed commit
  `676c58ee37ae4d3661ffca68150f37bfe84adabc`. The
  reusable checks that the tag is on `master` and names `package.json`'s version, writes the conformance report from the
  committed `dist/`, packs the tarball, writes bare-name `SHA256SUMS` and checks the files against the sums, then creates
  a non-draft GitHub Release. It does not run the gate: the tag goes on a commit whose `ci` passed. See
  [Release](release.md).
- `docs` runs on a push to `master`, or by hand. It builds the site with the pinned tools and publishes it to GitHub
  Pages through `actions/configure-pages`, `actions/upload-pages-artifact` and `actions/deploy-pages`, each pinned by
  commit. Its deploy job carries the condition, so a manual run from another branch builds and stops. The master turns
  Pages on; until then the site is not served.

## Pull requests

A pull request from a fork waits for approval before its jobs run. CI checks `master` and every pull request; it never
pushes to a branch.
