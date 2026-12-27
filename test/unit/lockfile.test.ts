// The lockfile resolves cross-spawn past GHSA-ghv9-86vm-4v8m, whose vulnerable range is >=7.0.0 <7.1.0.
// @opencode/util pins cross-spawn 7.0.6 exactly, so a dependency bump cannot lift it; package.json carries a root
// overrides entry instead. This test fails if a lockfile regeneration loses the override.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

interface Lockfile {
  readonly packages: Record<string, { readonly version?: string; readonly resolved?: string }>
}

const lock = JSON.parse(readFileSync(new URL("../../package-lock.json", import.meta.url), "utf8")) as Lockfile

test("plugin-contract resolves over git+https from the tag's commit", () => {
  const entry = lock.packages["node_modules/@we-the-rebel-alliance/plugin-contract"]
  assert.ok(entry !== undefined, "the lockfile resolves plugin-contract")
  assert.equal(entry.version, "0.0.0-beta.4")
  assert.match(
    entry.resolved ?? "",
    /^git\+https:\/\/github\.com\/we-the-rebel-alliance\/plugin-contract\.git#df67af905f984eb7d88ec2eae63bedfa25e61bc2$/,
  )
})

test("the lockfile resolves no cross-spawn inside GHSA-ghv9-86vm-4v8m", () => {
  const copies = Object.entries(lock.packages).filter(
    ([path]) => path === "node_modules/cross-spawn" || path.endsWith("/node_modules/cross-spawn"),
  )
  assert.ok(copies.length > 0, "the lockfile resolves cross-spawn")
  for (const [path, entry] of copies) {
    const version = entry.version ?? "0.0.0"
    const [major = 0, minor = 0] = version.split(".").map(Number)
    assert.ok(
      major > 7 || (major === 7 && minor >= 1),
      `${path} resolves cross-spawn ${version}; 7.1.0 or later leaves GHSA-ghv9-86vm-4v8m`,
    )
  }
})
