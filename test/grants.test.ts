/**
 * The fixture's recorded grants: the host key verifies the recorded cases, and each refusal is the one the recording
 * names. The plugin itself verifies a real grant through `register`'s own wiring; this proves the recording is real.
 */
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { verifyGrant } from "@we-the-rebel-alliance/plugin-contract/grant"

interface GrantCase {
  readonly name: string
  readonly token: string
  readonly input: Readonly<Record<string, unknown>>
  readonly request: Readonly<Record<string, unknown>>
  readonly store: { readonly used: readonly string[] }
  readonly expect: { readonly ok: boolean; readonly code?: string }
}

const fixture = JSON.parse(readFileSync(new URL("../fixtures/conformance.json", import.meta.url), "utf8")) as {
  readonly grants: { readonly publicKey: string; readonly cases: readonly GrantCase[] }
}

test("the recorded key is a public key and the five cases are the contract's own", () => {
  assert.ok(fixture.grants.publicKey.startsWith("-----BEGIN PUBLIC KEY-----"))
  assert.doesNotMatch(fixture.grants.publicKey, /PRIVATE KEY/)
  assert.deepEqual(
    fixture.grants.cases.map((item) => item.name),
    ["valid", "wrong audience", "replayed", "expired", "digest mismatch"],
  )
  assert.deepEqual(
    fixture.grants.cases.map((item) => item.expect.code ?? "ok"),
    ["ok", "GRANT_AUDIENCE_MISMATCH", "GRANT_REPLAYED", "GRANT_EXPIRED", "GRANT_DIGEST_MISMATCH"],
  )
})

test("every recorded grant answers what the recording says", async () => {
  for (const item of fixture.grants.cases) {
    const used = new Set(item.store.used)
    const header = JSON.parse(Buffer.from(item.token.split(".")[0] ?? "", "base64url").toString("utf8")) as { kid?: string }
    const outcome = await verifyGrant({
      ...(item.request as unknown as Parameters<typeof verifyGrant>[0]),
      grant: item.token,
      input: item.input,
      keys: { keys: { [header.kid ?? "host"]: fixture.grants.publicKey } },
      store: {
        consume: async (claims) => {
          if (used.has(claims.jti)) return false
          used.add(claims.jti)
          return true
        },
      },
    })
    assert.equal(outcome.ok, item.expect.ok, item.name)
    if (!item.expect.ok) {
      assert.equal(outcome.ok ? undefined : outcome.code, item.expect.code, item.name)
    }
  }
})
