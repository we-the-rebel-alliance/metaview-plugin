import assert from "node:assert/strict"
import { test } from "node:test"
import { assertHost } from "@we-the-rebel-alliance/plugin-contract/register"
import { manifest } from "../src/manifest.ts"

const context = (version: string, options: Readonly<Record<string, unknown>> = {}) => ({ app: { version }, options })

test("the exact supported host 2.6.7 starts the plugin, and no tested binary is claimed yet", () => {
  const status = assertHost(context("2.6.7"), manifest)
  assert.deepEqual(status, {
    version: "2.6.7",
    range: "2.6.7",
    testedOn: [],
    tested: false,
    note: "OpenCode 2.6.7 is the supported target for metaview, and has not been recorded as tested yet.",
  })
  assert.equal(manifest.plugin.host.opencode, "2.6.7")
  assert.deepEqual(manifest.plugin.host.tested, [])
})

test("every other host gets untested status and still starts, even with allowUntestedHost", () => {
  for (const version of ["2.6.6", "2.6.4", "2.5.1", "2.7.0", "2.5.0", "not a version"]) {
    for (const options of [{}, { allowUntestedHost: true }]) {
      const status = assertHost(context(version, options), manifest)
      assert.equal(status.version, version)
      assert.equal(status.range, "2.6.7")
      assert.deepEqual(status.testedOn, [])
      assert.equal(status.tested, false)
      assert.match(status.note ?? "", new RegExp(`OpenCode ${version} is untested with metaview`))
    }
  }
})

test("a missing required host API refuses with UNAVAILABLE naming the missing API", () => {
  assert.throws(
    () => assertHost({ app: { version: "2.6.7" }, options: {}, permission: {} } as unknown as Parameters<typeof assertHost>[0], manifest),
    (error: unknown) =>
      error instanceof Error &&
      error.message.startsWith("UNAVAILABLE: metaview needs ") &&
      error.message.includes("ctx.permission.assert") &&
      error.message.includes("Next step: "),
  )
})
