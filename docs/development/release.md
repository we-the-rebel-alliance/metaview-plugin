# Release

Releases are tags, not npm packages. A consumer pins the tag:

```sh
opencode plugin add github:we-the-rebel-alliance/metaview-plugin#v0.0.0-beta.2
```

## Cutting a release

A release is prepared in one pull request, `chore(release): prepare vX.Y.Z`, with:

- the version in `package.json` and `package-lock.json`;
- the `CHANGELOG.md` section;
- `npx plugin-kit docs` if the manifest changed.

An annotated tag `v<version>` on a green commit of `master` starts `release.yml`, which:

1. checks that the tag is on `master` and names the package's version;
2. writes the conformance report from the committed `dist/` and packs the tarball;
3. writes `SHA256SUMS` from inside `release/`, so each sum names its file by bare name, and checks the files against it;
4. creates a non-draft GitHub Release with the tarball, `conformance.json` and `SHA256SUMS`.

It does not run the gate: a tag goes on a commit whose `ci` passed. Each sum names the file beside it, so
`sha256sum -c SHA256SUMS` passes in the folder a person downloads.

## The version line

While the plugin is `0.x`, a minor release may break. Only the latest release is supported, and the security policy says
so.
