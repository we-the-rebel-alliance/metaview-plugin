/**
 * Host-owned sign-in screens, synthetic host scope rendering and account matching. The production sidecar is neutral;
 * the neutral, alternate-brand and scope fixtures here are synthetic host inputs, not Metaview scope captures. The
 * plugin runtime reports no scopes and never claims verified OAuth scopes.
 */
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { connectionPage, connectionView, type ConnectionInput, type ConnectionTarget } from "@we-the-rebel-alliance/plugin-contract/presentation"
import { parsePresentation, type PluginPresentation } from "@we-the-rebel-alliance/plugin-contract/presentation"
import { manifest } from "../src/manifest.ts"

interface SignInFixture {
  readonly requestedScopes: readonly string[]
  readonly grantedScopes: readonly string[]
  readonly target: ConnectionTarget
  readonly otherAccountTarget: ConnectionTarget
  readonly freshAttemptTarget: ConnectionTarget
  readonly alternateBrands: readonly { readonly name: string; readonly accent: string }[]
}

const root = new URL("../", import.meta.url)
const sidecar = JSON.parse(readFileSync(new URL("presentation.v1.json", root), "utf8")) as unknown
const presentation: PluginPresentation = parsePresentation(sidecar, manifest)
const fixture = JSON.parse(readFileSync(new URL("test/fixtures/sign-in.json", root), "utf8")) as SignInFixture
const providerIcon = "data:image/png;base64," + readFileSync(new URL("assets/icon-128.png", root)).toString("base64")

test("the production presentation sidecar is neutral, v1 and matches the v2 manifest and account requirement", () => {
  assert.equal(presentation.schemaVersion, 1)
  assert.equal(presentation.provider.id, manifest.plugin.name)
  assert.equal(presentation.provider.label, manifest.plugin.title)
  assert.deepEqual(presentation.connection?.setup, { kind: "provider_registration", audience: "admin" })
  assert.equal(presentation.connection?.scopeDescriptions, undefined, "unknown provider scopes stay visible verbatim")
  assert.match(presentation.connection?.instructions ?? "", /does not verify Metaview's granted scopes/)
  assert.doesNotMatch(presentation.connection?.instructions ?? "", /access the host verifies/)
  const text = readFileSync(new URL("presentation.v1.json", root), "utf8")
  for (const brand of fixture.alternateBrands) assert.equal(text.includes(brand.name), false, "production artwork names no deployment brand")
  assert.doesNotMatch(text, /https?:|redirect|callback|client[_-]?secret|access[_-]?token|password/i)
  for (const icon of manifest.plugin.icons) {
    assert.ok(presentation.artwork.some((entry) => entry.iconIndex >= 0), `${icon.src} has artwork`)
  }
})

test("review shows synthetic requested access, unknown scope text verbatim, and neutral or alternate-brand screens", () => {
  const review: ConnectionInput = {
    presentation,
    providerIcon,
    stage: "review",
    scopes: fixture.requestedScopes,
    account: "work",
  }
  const view = connectionView(review)
  assert.equal(view.stage, "review")
  assert.equal(view.provider, manifest.plugin.title)
  assert.equal(view.accountLabel, "Metaview account")
  assert.deepEqual(view.access, fixture.requestedScopes.map((scope) => ({ scope, description: scope })))
  assert.match(view.title, /Connect Metaview/)

  const neutral = connectionPage(review)
  assert.ok(neutral.includes(manifest.plugin.title))
  assert.match(neutral, /Content-Security-Policy" content="default-src 'none'/)
  assert.doesNotMatch(neutral, /<script|<form|https?:\/\//i)
  for (const brand of fixture.alternateBrands) {
    assert.equal(neutral.includes(brand.name), false, "the neutral screen names no deployment brand")
    const branded = connectionPage({ ...review, brand, theme: "dark" })
    assert.ok(branded.includes(brand.name))
    assert.ok(branded.includes(brand.accent))
    assert.equal(branded.includes(fixture.alternateBrands.find((entry) => entry.name !== brand.name)?.name ?? ""), false)
  }
  // Unfamiliar scope text is escaped as text, never markup.
  const strange = connectionPage({ ...review, scopes: ["<img src=x onerror=alert(1)>"] })
  assert.equal(connectionView({ ...review, scopes: ["<img src=x onerror=alert(1)>"] }).access[0]?.description, "<img src=x onerror=alert(1)>")
  assert.equal(strange.includes("<img src=x"), false)
  assert.ok(strange.includes("&lt;img src=x onerror=alert(1)&gt;"))
})

test("a callback is pending, a fresh matching host observation shows only its synthetic scopes, and the sidecar claims none verified", () => {
  const base: ConnectionInput = {
    presentation,
    providerIcon,
    stage: "connected",
    scopes: fixture.requestedScopes,
    target: fixture.target,
  }
  // Callback alone never confirms connection.
  for (const stage of ["received", "verifying"] as const) {
    const pending = connectionView({ ...base, stage: stage === "received" ? "received" : "verifying" })
    assert.notEqual(pending.stage, "connected")
    assert.deepEqual(pending.access, [])
  }
  assert.equal(connectionView(base).stage, "verifying", "no observation is unconfirmed")
  assert.equal(
    connectionView({
      ...base,
      observation: { target: fixture.target, state: "needs_sign_in", grantedScopes: fixture.grantedScopes },
    }).stage,
    "failed",
  )

  const connected = connectionView({
    ...base,
    observation: { target: fixture.target, state: "ready", grantedScopes: fixture.grantedScopes },
  })
  assert.equal(connected.stage, "connected")
  assert.deepEqual(connected.access, fixture.grantedScopes.map((scope) => ({ scope, description: scope })))
  assert.ok(connected.access.length < fixture.requestedScopes.length, "a reduced grant displays limited access, not requested access")
  assert.equal(connected.access.some((entry) => entry.scope === "ats:read"), false)
})

test("a wrong account, workspace, subject, provider or stale attempt never reports connected", () => {
  const observation = { target: fixture.target, state: "ready" as const, grantedScopes: fixture.grantedScopes }
  const mismatches: readonly [string, Partial<ConnectionTarget> | ConnectionTarget][] = [
    ["another alias", fixture.otherAccountTarget],
    ["another workspace", { ...fixture.target, workspace: "synthetic-workspace-personal" }],
    ["another subject", { ...fixture.target, subject: "synthetic-person-2" }],
    ["another provider", { ...fixture.target, provider: "other" }],
    ["another host", { ...fixture.target, host: "host-other" }],
    ["stale attempt", { ...fixture.target, attempt: "attempt-old" }],
  ]
  for (const [label, target] of mismatches) {
    const view = connectionView({
      presentation,
      providerIcon,
      stage: "connected",
      target: target as ConnectionTarget,
      observation,
    })
    assert.notEqual(view.stage, "connected", label)
    assert.equal(view.stage, "failed", label)
    assert.deepEqual(view.access, [], label)
  }
  const fresh = connectionView({
    presentation,
    providerIcon,
    stage: "connected",
    target: fixture.freshAttemptTarget,
    observation: { target: fixture.freshAttemptTarget, state: "ready", grantedScopes: fixture.grantedScopes },
  })
  assert.equal(fresh.stage, "connected", "a fresh matching attempt can connect")
  for (const stage of ["cancelled", "expired", "failed", "unavailable"] as const) {
    const view = connectionView({ presentation, providerIcon, stage })
    assert.equal(view.stage, stage)
    assert.ok(view.body.length > 0)
  }
})
